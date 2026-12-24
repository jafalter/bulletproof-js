const assert = require('assert');
const cryptoutils = require('bigint-crypto-utils');

const Factory = require('../src/ProofFactory');
const UncompressedBulletproof = require('../src/UncompressedBulletproof');
const CompressedBulletproof = require('../src/CompressedBulletproof');
const BigIntVector = require('../src/BigIntVector');
const PointVector = require('../src/PointVector');
const ProofUtils = require('../src/ProofUtils');
const Utils = require('../src/Utils');
const Maths = require('../src/Maths');
const constants = require('../src/Constants');

const n = constants.secp256k1.n;
const G = constants.gens.G;
const H = constants.gens.H;
const up = 64n;
const testTimeout = 20000;

const mul = (P, k) => P.mul(Utils.toBN(Maths.mod(k, n)));
const commit = (v, bf) => mul(G, v).add(mul(H, bf));
const range = [...Array(Number(up)).keys()].map(BigInt);
const vec = (arr, order) => {
    const v = new BigIntVector(order);
    arr.forEach((e) => v.addElem(Maths.mod(e, order)));
    return v;
};

/**
 * Pick arbitrary openings and solve the verification equations for S and T1.
 * This is what an attacker does who knows the challenges in advance.
 */
function solveForChallenges(V, {y, z, x}, order, taux, mu) {
    const lx = vec(range.map((i) => i + 3n), order);
    const rx = vec(range.map((i) => i + 9n), order);
    const dot = Maths.mod(lx.multVectorToScalar(rx), order);
    const A = mul(G, 11n);
    const T2 = mul(G, 13n);
    const xinv = cryptoutils.modInv(x, n);
    const y_n = BigIntVector.getVectorToPowerN(y, up, order);
    const y_ninv = BigIntVector.getVectorToPowerModInvN(y, up, order);
    const zsq = Maths.mod(z ** 2n, order);

    const T1 = mul(commit(dot, taux)
        .add(mul(V, -zsq))
        .add(mul(G, -ProofUtils.delta(y_n, z, order)))
        .add(mul(T2, -Maths.mod(x ** 2n, order))), xinv);

    const vecG = PointVector.getVectorShallueVanDeWoestijne('G', up);
    const vecH2 = PointVector.getVectorShallueVanDeWoestijne('H', up).multWithBigIntVector(y_ninv);
    const l1 = y_n.multWithScalar(z).addVector(BigIntVector.getVectorToPowerN(2n, up, order).multWithScalar(zsq));
    const vec_z = BigIntVector.getVectorWithOnlyScalar(z, up, order);
    const S = mul(vecG.multWithBigIntVector(lx).toSinglePoint()
        .add(vecH2.multWithBigIntVector(rx).toSinglePoint())
        .add(vecH2.multWithBigIntVector(l1).toSinglePoint().neg())
        .add(vecG.multWithBigIntVector(vec_z).toSinglePoint())
        .add(mul(H, mu))
        .add(A.neg()), xinv);
    return new UncompressedBulletproof(A, S, T1, T2, dot, taux, mu, lx, rx, order);
}

describe('Forged proofs should be rejected (#14)', () => {

    const tooBig = 2n ** up + 12345n;

    it('Should make every challenge depend on everything sent before', () => {
        const base = { A: mul(G, 2n), S: mul(G, 3n), T1: mul(G, 4n), T2: mul(G, 5n), dot: 1n, taux: 2n, mu: 3n, order: n };
        const get = (change, V = G, u = up, b = H, v = G) => {
            const p = Object.assign({}, base, change);
            const c = ProofUtils.getChallenges(p, V, u, b, v);
            return [c.y, c.z, c.x, ProofUtils.getInnerProductChallenge(c.T, p)];
        };
        const ref = get({});
        assert(new Set(ref).size === 4);
        const other = mul(G, 99n);
        const firstChanged = (c) => c.findIndex((e, i) => e !== ref[i]);
        const allChangedFrom = (c, i) => firstChanged(c) === i && c.slice(i).every((e, j) => e !== ref[i + j]);
        assert(allChangedFrom(get({}, other), 0), 'V');
        assert(allChangedFrom(get({}, G, 32n), 0), 'range');
        assert(allChangedFrom(get({}, G, up, other), 0), 'blinding generator');
        assert(allChangedFrom(get({}, G, up, H, other), 0), 'value generator');
        assert(allChangedFrom(get({A: other}), 0), 'A');
        assert(allChangedFrom(get({S: other}), 0), 'S');
        assert(allChangedFrom(get({T1: other}), 2), 'T1');
        assert(allChangedFrom(get({T2: other}), 2), 'T2');
        assert(allChangedFrom(get({dot: 9n}), 3), 'dot');
        assert(allChangedFrom(get({taux: 9n}), 3), 'taux');
        assert(allChangedFrom(get({mu: 9n}), 3), 'mu');
    });

    it('Should reject a proof whose S and T1 were chosen after the challenges', () => {
        const V = commit(tooBig, 777n);
        // S and T1 are still placeholders when the attacker computes the challenges
        const guess = ProofUtils.getChallenges({ A: mul(G, 11n), S: G, T1: G, T2: mul(G, 13n), order: n }, V, up, H, G);
        const forged = solveForChallenges(V, guess, n, 99n, 55n);

        // The forgery itself is sound: it verifies if the challenges are predictable
        const orig = ProofUtils.getChallenges;
        ProofUtils.getChallenges = () => guess;
        try {
            assert(forged.verify(V, 0n, up) === true);
        } finally {
            ProofUtils.getChallenges = orig;
        }
        assert(forged.verify(V, 0n, up) === false);
    }).timeout(testTimeout);

    it('Should reject a proof whose commitment was chosen after the challenges', () => {
        const alpha = 21n, rho = 22n, t1 = 31n, t2 = 32n, taux = 41n;
        const base = { A: mul(H, alpha), S: mul(H, rho), T1: mul(G, t1), T2: mul(G, t2), order: n };
        const decoy = mul(G, 2n);
        const guess = ProofUtils.getChallenges(base, decoy, up, H, G);
        const {y, z, x} = guess;
        const zsq = Maths.mod(z ** 2n, n);
        const y_n = BigIntVector.getVectorToPowerN(y, up, n);
        const lx = vec(range.map(() => -z), n);
        const rx = y_n.multWithScalar(z).addVector(BigIntVector.getVectorToPowerN(2n, up, n).multWithScalar(zsq));
        const dot = Maths.mod(lx.multVectorToScalar(rx), n);

        const zsqinv = cryptoutils.modInv(zsq, n);
        const v = Maths.mod((dot - ProofUtils.delta(y_n, z, n) - x * t1 - x * x * t2) * zsqinv, n);
        assert(v >= 2n ** up);
        const V = commit(v, taux * zsqinv);
        const forged = new UncompressedBulletproof(base.A, base.S, base.T1, base.T2, dot, taux, Maths.mod(alpha + rho * x, n), lx, rx, n);

        const orig = ProofUtils.getChallenges;
        ProofUtils.getChallenges = () => guess;
        try {
            assert(forged.verify(V, 0n, up) === true);
        } finally {
            ProofUtils.getChallenges = orig;
        }
        assert(forged.verify(V, 0n, up) === false);
        assert(forged.compressProof(decoy).verify(V, 0n, up) === false);
    }).timeout(testTimeout);

    it('Should reject a proof which brings its own small group order', () => {
        const V = commit(tooBig, 777n);
        const order = 3n;
        const want = { y: 1n, z: 1n, x: 1n };
        // With only 27 possible challenges the attacker can just try until the guess is right
        let forged = null;
        for( let i = 0n; i < 200n && forged === null; i++ ) {
            const prf = solveForChallenges(V, want, order, i % 3n, i);
            let c;
            // A challenge of 0 can't be encoded as point, the attacker just tries again
            try { c = ProofUtils.getChallenges(prf, V, up, H, G); } catch (e) { continue; }
            if( c.y === want.y && c.z === want.z && c.x === want.x ) { forged = prf; }
        }
        assert(forged !== null, 'no matching challenges found');
        assert(forged.verify(V, 0n, up) === false);
    }).timeout(120000);

    it('Should reject manipulated proofs', () => {
        const V = commit(25n, 777n);
        const prf = Factory.computeBulletproof(25n, 777n, V, G, H, 0n, up, n, false);
        const json = prf.compressProof(V).toJson();
        const load = (change) => {
            const obj = JSON.parse(json);
            change(obj);
            return CompressedBulletproof.fromJsonString(JSON.stringify(obj));
        };
        const other = mul(G, 5n).encode('hex');
        assert(load(() => {}).verify(V, 0n, up) === true);
        assert(load(() => {}).verify(commit(26n, 777n), 0n, up) === false);
        for( let k of ['A', 'S', 'T1', 'T2'] ) {
            assert(load((o) => { o[k] = other; }).verify(V, 0n, up) === false, k);
        }
        for( let k of ['dot', 'taux', 'mu', 'a0', 'b0', 'a1', 'b1'] ) {
            assert(load((o) => { o[k] = '0x5'; }).verify(V, 0n, up) === false, k);
        }
        assert(load((o) => { o.order = '0x3'; }).verify(V, 0n, up) === false, 'order');
        assert(load((o) => { o.ind.pop(); }).verify(V, 0n, up) === false, 'missing round');
        assert(load((o) => { o.ind.push(o.ind[0]); }).verify(V, 0n, up) === false, 'additional round');
        assert(load((o) => { o.ind = []; }).verify(V, 0n, up) === false, 'no rounds');
    }).timeout(120000);
});
