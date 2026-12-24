const cryptoutils = require('bigint-crypto-utils');

var EC = require('elliptic').ec;

const constants = require('./Constants');
const RangeProof = require('./RangeProof');
const PointVector = require('./PointVector');
const Utils = require('./Utils');
const Maths = require('./Maths');
const BigIntVector = require('./BigIntVector');
const ProofUtils = require('./ProofUtils');

const ec = new EC('secp256k1');
const secp256k1 = constants.secp256k1;

class CompressedBulletproof extends RangeProof {

    /**
     * Get CompressedBulletproof from serialzed
     * json string
     *
     * @param str {string}
     * @return {CompressedBulletproof}
     */
    static fromJsonString(str) {
        const obj = JSON.parse(str);

        const intTerms = [];
        for( let intT of obj.ind ) {
            intTerms.push({
                L : ec.keyFromPublic(intT.L, 'hex').pub,
                R : ec.keyFromPublic(intT.R, 'hex').pub,
            });
        }

        return new CompressedBulletproof(
            ec.keyFromPublic(obj.A, 'hex').pub,
            ec.keyFromPublic(obj.S, 'hex').pub,
            ec.keyFromPublic(obj.T1, 'hex').pub,
            ec.keyFromPublic(obj.T2, 'hex').pub,
            BigInt(obj.dot),
            BigInt(obj.taux),
            BigInt(obj.mu),
            BigInt(obj.a0),
            BigInt(obj.b0),
            BigInt(obj.a1),
            BigInt(obj.b1),
            intTerms,
            BigInt(obj.order)
        );
    }

    /**
     * Create an instance of CompressedBulletproof from a hex
     * encoded string (compatible with secp256k1-zkp)
     *
     * @param str {string}
     * @param nmbrRounds {int} the number of inner product rounds
     * @return {CompressedBulletproof}
     * @throws {Error} if the string is not a correctly encoded proof
     */
    static fromByteString(str, nmbrRounds=5) {
        const nmbrPoints = nmbrRounds * 2;
        const signBytes = Math.ceil(nmbrPoints / 8);
        if( !/^[0-9a-f]*$/i.test(str) || str.length !== 2 * (7 * 32 + 1 + 4 * 32 + signBytes + nmbrPoints * 32) ) {
            throw new Error("Invalid proof length or encoding");
        }
        let pos = 0;
        const read = (bytes) => {
            pos += bytes * 2;
            return str.substring(pos - bytes * 2, pos);
        };
        const readScalar = () => {
            const s = BigInt('0x' + read(32));
            if( s >= secp256k1.n ) { throw new Error("Scalar is bigger than the group order"); }
            return s;
        };
        // Points start with a bitfield, a bit is set if the y coordinate is not a square
        const readPoints = (nmbr) => {
            const signs = read(Math.ceil(nmbr / 8)).match(/../g).map((b) => parseInt(b, 16));
            const points = [];
            for( let i = 0; i < nmbr; i++ ) {
                const isSquare = ((signs[Math.floor(i / 8)] >> (i % 8)) & 1) === 0;
                points.push(Utils.decodePoint(read(32), isSquare));
            }
            return points;
        };

        // taux and mu are negated so the verifier doesn't have to
        const taux = Maths.mod(-readScalar(), secp256k1.n);
        const mu = Maths.mod(-readScalar(), secp256k1.n);
        const [A, S, T1, T2] = readPoints(4);
        const dot = readScalar();
        const a0 = readScalar();
        const a1 = readScalar();
        const b0 = readScalar();
        const b1 = readScalar();
        const points = readPoints(nmbrPoints);
        const terms = [];
        for( let i = 0; i < nmbrPoints; i += 2 ) {
            terms.push({ L : points[i], R : points[i + 1] });
        }
        return new CompressedBulletproof(A, S, T1, T2, dot, taux, mu, a0, b0, a1, b1, terms, secp256k1.n);
    }

    /**
     *
     * @param A {Point} Vector pedersen commitment committing to a_L and a_R the amount split into a vector which is the amount in binary and a vector containing exponents of 2
     * @param S {Point} Vector pedersen commitment committing to s_L and s_R the blinding vectors
     * @param T1 {Point} Pedersen commitment to dot
     * @param T2 {Point} Pedersen commitment to dot²
     * @param dot {BigInt} Polynomial t() evaluated with challenge x
     * @param taux {BigInt} Opening blinding factor for t() to verify the correctness of t(x)
     * @param mu {BigInt} Opening mu of the combined blinding factors using in A and S to verify correctness of l(x) and r(x)
     * @param a0 {BigInt} The first element of the end vector a
     * @param b0 {BigInt} The first element of the end vector b
     * @param a1 {BigInt} The second element of the end vector a
     * @param b1 {BigInt} The second element of the end vector b
     * @param ind {{ L : Point, R : Point}[]} indeterminante variables
     * @param order {BigInt} curve order
     */
    constructor(A, S, T1, T2, dot, taux, mu, a0, b0, a1, b1, ind, order) {
        super();
        this.A = A;
        this.S = S;
        this.T1 = T1;
        this.T2 = T2;
        this.dot = dot;
        this.taux = taux;
        this.mu = mu;
        this.a = new BigIntVector(order);
        this.b = new BigIntVector(order);
        this.a.addElem(a0);
        this.a.addElem(a1);
        this.b.addElem(b0);
        this.b.addElem(b1);
        this.ind = ind;
        this.order = order;
    }

    verify(V, low, up, blindGen=constants.gens.H, valueGen=constants.gens.G) {
        if(low !== 0n ) {
            throw new Error("Currenlty only range proofs from 0 to n are allowed");
        }

        // Every round of the inner product proof halves the vectors
        let len = BigInt(up);
        for( let i = 0; i < this.ind.length; i++ ) {
            if( len % 2n !== 0n ) { return false; }
            len /= 2n;
        }
        if( this.ind.length === 0 || len !== BigInt(constants.essentials.END_VECTOR_LENGTH) ) { return false; }

        const points = [V, this.A, this.S, this.T1, this.T2];
        for( let t of this.ind ) { points.push(t.L, t.R); }
        if( !ProofUtils.isWellFormed(this, points) ) { return false; }

        const { T, y, z, x } = ProofUtils.getChallenges(this, V, valueGen);

        // Indeterminate variable w
        const w = ProofUtils.getInnerProductChallenge(T, this);
        const wBN = Utils.toBN(w);
        const Q = blindGen.mul(wBN);

        // Now we verify that t() is the right polynomial
        const zsq = Maths.mod(z ** 2n, this.order);
        const y_n = BigIntVector.getVectorToPowerN( y, up, this.order );
        const xsq = Maths.mod(x ** 2n, this.order);

        const leftEq = Utils.getPedersenCommitment(this.dot, this.taux, this.order, blindGen, valueGen);
        const rightEq = V.mul(Utils.toBN(zsq)).add(valueGen.mul(Utils.toBN(ProofUtils.delta(y_n, z, this.order)))).add(this.T1.mul(Utils.toBN(x))).add(this.T2.mul(Utils.toBN(xsq)));
        if( leftEq.eq(rightEq) === false ) { return false; }

        // Now prove validity of lx and rx
        // Now prove validity of lx and rx
        const y_ninv = BigIntVector.getVectorToPowerModInvN( y, up, this.order);
        const vecG = PointVector.getVectorShallueVanDeWoestijne('G', up);
        const vecH = PointVector.getVectorShallueVanDeWoestijne("H", up);
        const vecH2 = vecH.multWithBigIntVector(y_ninv);

        const E = blindGen.mul(Utils.toBN(this.mu));
        const Einv = E.neg();
        const Bx = Utils.toBN(x);
        const vec_z = BigIntVector.getVectorWithOnlyScalar(z, up, this.order);

        const two_n  = BigIntVector.getVectorToPowerN(2n, BigInt(y_n.length()), this.order);
        const twos_times_zsq = two_n.multWithScalar(zsq);

        const l1 = y_n.multWithScalar(z).addVector(twos_times_zsq);
        const l2 = vec_z.addVector(y_ninv.multWithScalar(zsq).multVector(two_n));

        const P1 = Einv.add(this.A).add(this.S.mul(Bx)).add(vecH2.multWithBigIntVector(l1).toSinglePoint()).add(vecG.multWithBigIntVector(vec_z).toSinglePoint().neg());
        const P2 = Einv.add(this.A).add(this.S.mul(Bx)).add(vecH.multWithBigIntVector(l2).toSinglePoint()).add(vecG.multWithBigIntVector(vec_z).toSinglePoint().neg());

        if( P1.eq(P2) === false ) { return false; }

        // Now we prove the < lx, rx > = dot relation using the output of inner product proof
        const P = P1;
        const c = this.dot;
        const cBN = Utils.toBN(c);

        // Get challenges u_k via Fiat Shamir
        for( let i = 0; i < this.ind.length; i++ ) {
            T.addPoints(this.ind[i].L, this.ind[i].R);
            this.ind[i].u = Utils.getFiatShamirChallengeTranscript(T, this.order);
        }

        const leftSide = P.add(Q.mul(cBN));
        const L0 = this.ind[0].L;
        const R0 = this.ind[0].R;
        const u0 = this.ind[0].u;
        const u02 = Maths.mod(u0 ** 2n, this.order);
        const u02BN = Utils.toBN(u02);
        const u02inv = cryptoutils.modInv(u02, this.order);
        const u02invBN = Utils.toBN(u02inv);

        // Calculate G0 and H0
        let Gsum = vecG.clone();
        let Hsum = vecH2.clone();
        let i = 0;
        while (Gsum.length() > constants.essentials.END_VECTOR_LENGTH) {
            const Ghi = new PointVector();
            const Glo = new PointVector();
            const Hhi = new PointVector();
            const Hlo = new PointVector();

            // Fold neighbouring elements, lo are the even and hi the odd ones
            for( let j = 0; j < Gsum.length(); j++ ) {
                if( j % 2 === 0 ) {
                    Glo.addElem(Gsum.get(j));
                    Hlo.addElem(Hsum.get(j));
                }
                else {
                    Ghi.addElem(Gsum.get(j));
                    Hhi.addElem(Hsum.get(j));
                }
            }

            Gsum = new PointVector();
            Hsum = new PointVector();

            const u = this.ind[i].u;
            const uinv = cryptoutils.modInv(u, this.order);
            const uBN = Utils.toBN(u);
            const uinvBN = Utils.toBN(uinv);

            for( let j = 0; j < Glo.length(); j++ ) {
                Gsum.addElem(Glo.get(j).mul(uinvBN).add(Ghi.get(j).mul(uBN)));
                Hsum.addElem(Hlo.get(j).mul(uBN).add(Hhi.get(j).mul(uinvBN)));
            }
            i++;
        }

        let det = L0.mul(u02BN).add(R0.mul(u02invBN));
        for( let j = 1; j < this.ind.length; j++ ) {
            const Lj = this.ind[j].L;
            const Rj = this.ind[j].R;
            const uj = this.ind[j].u;
            const uj2 = Maths.mod(uj ** 2n, this.order);
            const uj2BN = Utils.toBN(uj2);
            const uj2inv = cryptoutils.modInv(uj2, this.order);
            const uj2invBN = Utils.toBN(uj2inv);
            det = det.add(Lj.mul(uj2BN)).add(Rj.mul(uj2invBN));
        }
        const a0b0BN = Utils.toBN(Maths.mod(this.a.multVector(this.b).toScalar(), this.order));

        const detinv = det.neg();
        const rightSide = Gsum.multWithBigIntVector(this.a).toSinglePoint().add(Hsum.multWithBigIntVector(this.b).toSinglePoint()).add(Q.mul(a0b0BN)).add(detinv);
        return leftSide.eq(rightSide);
    }

    equals(e) {
        if ( !(e instanceof CompressedBulletproof) ) {
            return false;
        }
        if( this.ind.length !== e.ind.length ) {
            return false;
        }
        for(let i = 0; i < this.ind.length; i++ ) {
            const t1 = this.ind[i];
            const t2 = e.ind[i];
            if( !t1.L.eq(t2.L) || !t1.R.eq(t2.R) ) {
                return false;
            }
        }
        return this.A.eq(e.A) &&
            this.S.eq(e.S) &&
            this.T1.eq(e.T1) &&
            this.T2.eq(e.T2) &&
            this.dot === e.dot &&
            this.taux === e.taux &&
            this.mu === e.mu &&
            this.a.equals(e.a) &&
            this.b.equals(e.b) &&
            this.order === e.order;
    }

    toJson(pp=false) {
        const intTerms = [];
        for( let intT of this.ind ) {
            intTerms.push({
                L : intT.L.encode('hex'),
                R: intT.R.encode('hex')
            });
        }

        const obj = {
            A : this.A.encode('hex'),
            S : this.S.encode('hex'),
            T1 : this.T1.encode('hex'),
            T2 : this.T2.encode('hex'),
            dot : '0x' + this.dot.toString(16),
            taux : '0x' + this.taux.toString(16),
            mu : '0x' + this.mu.toString(16),
            a0 : '0x' + this.a.get(0).toString(16),
            b0 : '0x' + this.b.get(0).toString(16),
            a1 : '0x' + this.a.get(1).toString(16),
            b1 : '0x' + this.b.get(1).toString(16),
            ind : intTerms,
            order : '0x' + this.order.toString(16)
        };

        return pp ? JSON.stringify(obj, null, 2) : JSON.stringify(obj);
    }

    /**
     * Serialize the proof like secp256k1-zkp
     *
     * @return {string} hex encoded proof
     */
    toBytes() {
        // taux and mu are negated so the verifier doesn't have to
        let byteString = "";
        byteString += Utils.encodeBigIntScalar(Maths.mod(-this.taux, this.order));
        byteString += Utils.encodeBigIntScalar(Maths.mod(-this.mu, this.order));
        // Now we encode commitments A,S,T1,T2
        byteString += Utils.encodePoints([this.A, this.S, this.T1, this.T2]);
        // dot
        byteString += Utils.encodeBigIntScalar(this.dot);
        // End vector elements
        byteString += Utils.encodeBigIntScalar(this.a.get(0));
        byteString += Utils.encodeBigIntScalar(this.a.get(1));
        byteString += Utils.encodeBigIntScalar(this.b.get(0));
        byteString += Utils.encodeBigIntScalar(this.b.get(1));
        // Li, Ri
        const points = [];
        for( let elems of this.ind ) {
            points.push(elems.L);
            points.push(elems.R);
        }
        byteString += Utils.encodePoints(points);
        return byteString
    }
}

module.exports = CompressedBulletproof;