const Utils = require('./Utils');

/**
 * Fiat Shamir transcript, compatible with secp256k1-zkp (secp256k1_bulletproof_update_commit).
 * It is a hash chain: state = sha256(state || new data), starting with 32 zero bytes.
 *
 * Everything the verifier relies on has to be added before the challenge which
 * depends on it is computed, otherwise a prover can choose that value after
 * seeing the challenge and forge proofs.
 */
class Transcript {

    /**
     * Start a transcript which is bound to the statement being proven
     *
     * @param V {Point} pedersen commitment for which the range is proven
     * @param valueGen {Point} value generator
     * @return {Transcript}
     */
    static forStatement(V, valueGen) {
        const t = new Transcript();
        t.addPoints(V, valueGen);
        return t;
    }

    constructor() {
        this.state = '00'.repeat(32);
    }

    clone() {
        const t = new Transcript();
        t.state = this.state;
        return t;
    }

    /**
     * Add a pair of points
     *
     * @param l {Point}
     * @param r {Point}
     */
    addPoints(l, r) {
        const signs = (Utils.hasSquareY(l) ? 0 : 2) + (Utils.hasSquareY(r) ? 0 : 1);
        this._update('0' + signs + Utils.encodeX(l) + Utils.encodeX(r));
    }

    /**
     * @param scalars {BigInt[]}
     */
    addScalars(scalars) {
        this._update(scalars.map((s) => Utils.encodeBigIntScalar(s)).join(''));
    }

    /**
     * Hex encoded hash of everything added so far
     *
     * @return {string}
     */
    toString() {
        return this.state;
    }

    _update(hex) {
        this.state = Utils.sha256hextohex(this.state + hex);
    }
}

module.exports = Transcript;
