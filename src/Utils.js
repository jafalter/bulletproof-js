const sha256 = require('js-sha256').sha256;
const EC = require('elliptic').ec;
const BN = require('bn.js');

const constants = require('./Constants');
const Maths = require('./Maths');

const ec = new EC('secp256k1');

class Utils {

    /**
     * Try to coerce a scalar x to a curve point
     * meaning we try to find a y to the x.
     *
     * Notice that this can easily fail
     *
     * @param hex {string}
     * @return {Point}
     * @throws {Error} if not point was found
     */
    static scalarToPoint(hex) {
        try {
            return ec.keyFromPublic('02' + hex, 'hex').pub;
        } catch (e) {
            return ec.keyFromPublic('03' + hex, 'hex').pub;
        }
    }

    /**
     * Generate a sha256 hash and return
     * a hex string output
     *
     * @param msg {string}
     */
    static sha256strtohex(msg) {
        const hash = sha256.create();
        hash.update(msg);
        return hash.hex();
    }

    static sha256hextohex(hx) {
        const hash = sha256.create();
        const inp = Buffer.from(hx, 'hex');
        hash.update(inp);
        return hash.hex();
    }

    /**
     * Generate a sha256 hash of a elliptic curve point
     *
     * @param p {Point}
     */
    static sha256pointtohex(p) {
        return Utils.sha256hextohex(p.encode('hex'));
    }

    /**
     * Get Challenge value from Proof Transcript
     *
     * @param ts {Transcript} Transcript of the proof
     * @param n {BigInt} modulus to which challenge should be returned
     * @return {BigInt}
     */
    static getFiatShamirChallengeTranscript(ts, n) {
        if( typeof n !== 'bigint' ) {
            throw new Error("Please provide n as a BigInt value");
        }
        const hash = BigInt('0x' + ts.toString());
        const num = Maths.mod(hash, n);
        // Like in secp256k1-zkp, can't happen in practice for the real group order
        if( hash >= constants.secp256k1.n || num === 0n ) {
            throw new Error("Invalid challenge");
        }
        return num;
    }

    /**
     * Check if the y coordinate is a square (quadratic residue). secp256k1-zkp
     * uses this to encode the sign of points, instead of y being odd or even.
     *
     * @param p {Point}
     * @return {boolean}
     */
    static hasSquareY(p) {
        const y = p.getY().toRed(ec.curve.red);
        return y.redPow(ec.curve.p.subn(1).shrn(1)).cmp(ec.curve.one) === 0;
    }

    /**
     * @param p {Point}
     * @return {string} hex encoded x coordinate
     */
    static encodeX(p) {
        return p.getX().toString(16, 64);
    }

    /**
     * Get a point from its x coordinate
     *
     * @param x {string} hex encoded x coordinate
     * @param squareY {boolean} if the y coordinate has to be a square
     * @return {Point}
     * @throws {Error} if there is no such point
     */
    static decodePoint(x, squareY) {
        if( !/^[0-9a-f]{64}$/i.test(x) || BigInt('0x' + x) >= constants.secp256k1.p ) {
            throw new Error("Invalid x coordinate");
        }
        const p = ec.keyFromPublic('02' + x, 'hex').pub;
        return Utils.hasSquareY(p) === squareY ? p : p.neg();
    }

    /**
     * Encode a pedersen commitment like secp256k1-zkp (and Grin)
     *
     * @param V {Point}
     * @return {string} 33 bytes hex encoded
     */
    static encodeCommitment(V) {
        return (Utils.hasSquareY(V) ? '08' : '09') + Utils.encodeX(V);
    }

    /**
     * Decode a pedersen commitment serialized by secp256k1-zkp (and Grin)
     *
     * @param hex {string} 33 bytes hex encoded
     * @return {Point}
     */
    static decodeCommitment(hex) {
        const prefix = hex.substr(0, 2);
        if( hex.length !== 66 || (prefix !== '08' && prefix !== '09') ) {
            throw new Error("Invalid commitment");
        }
        return Utils.decodePoint(hex.substr(2), prefix === '08');
    }

    /**
     * Get a new orthogonal generator point by sha256 hashing a generator
     * This should not be done during proof creation or verification
     * use the constants
     *
     * @param G {Point}
     * @return {Point}
     */
    static getnewGenFromHashingGen(G) {
        let hashedG = Utils.sha256pointtohex(G);
        let point = null;
        while (point === null ) {
            try {
                point = Utils.scalarToPoint(hashedG);
            } catch (e) {
                //
                hashedG = (BigInt('0x' + hashedG) + constants.essentials.FIXED_INC).toString(16);
            }
        }
        console.log("Found a point " + point.encode('hex'));
        return point;
    }

    /**
     * Convert BigInt to BN (used in elliptic)
     *
     * @param bgint {BigInt}
     * @return {BN}
     */
    static toBN(bgint) {
        return new BN(bgint.toString(16), 'hex');
    }

    /**
     * Generate a Pedersen commitment
     * on secp256k1 curve
     *
     * @param v {BigInt} The value we want to commit to
     * @param x {BigInt} The blinding factor
     * @param n {BigInt} Optional group order
     * @param blindingGen {Point} Blinding generator point (default is H)
     * @param valueGen {Point} Optional value generator (default is G)
     */
    static getPedersenCommitment(v, x, n=false, blindingGen=constants.gens.H, valueGen=constants.gens.G) {
        const x_BN = Utils.toBN(n ? Maths.mod(x, n) : x);
        const v_BN = Utils.toBN(n ? Maths.mod(v, n) : v);

        return valueGen.mul(v_BN).add(blindingGen.mul(x_BN))
    }

    /**
     * @param bint {BigInt}
     * @return {string}
     */
    static encodeBigIntScalar(bint) {
        return bint.toString(16).padStart(64, '0');
    }

    /**
     * Encode points how it is done in libsec with the offset byte
     *
     * @param points Point[]
     */
    static encodePoints(points) {
        let output = "";
        const offsets = [];
        const nmbrOffsets = Math.ceil(points.length / 8);
        for ( let i = 0; i < nmbrOffsets; i++ ) {
            offsets.push([0,0,0,0,0,0,0,0]);
        }
        let offsetindex = 0;
        let offset = offsets[offsetindex];
        let counter = 0;
        for ( let j = 0; j < points.length; j++ ) {
            if( counter >= 8 ) {
                counter = 0;
                offsetindex++;
                offset = offsets[offsetindex];
            }
            const p = points[j];
            if( !Utils.hasSquareY(p) ) {
                const ix = 7 - Maths.mod(j, 8);
                offset[ix] = 1;
            }
            counter++;
            output += this.encodeX(p);
        }
        // Prepend the offset bytes
        let offsetStr = "";
        for( let o of offsets ) {
            const joined = o.join('');
            const b1 = parseInt(joined.substr(0,4), 2);
            const b2 = parseInt(joined.substr(4,4), 2);
            offsetStr += b1.toString(16);
            offsetStr += b2.toString(16);
        }
        return offsetStr + output;
    }

    /**
     * Generate a Vector Pedersen Commitment with blinding factor x
     *
     * @param l {Vector} Vector 1
     * @param r {Vector} Vector 2
     * @param vecG {PointVector} G vector
     * @param vecH {PointVector} H vector
     * @param x {BigInt} blinding factor
     * @param n {BigInt} optional group order
     * @param blindGen {Point} second Generator (If non provided we sha256 hash G)
     * @return {Point}
     */
    static getVectorPedersenCommitment(l, r, vecG, vecH, x, n=false, blindGen=constants.gens.H) {
        const P1 = vecG.multWithBigIntVector(l).toSinglePoint();
        const P2 = vecH.multWithBigIntVector(r).toSinglePoint();
        const B = blindGen.mul(Utils.toBN(x));
        return P1.add(P2).add(B);
    }
}

module.exports = Utils;