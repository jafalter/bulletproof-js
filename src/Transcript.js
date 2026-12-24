/**
 * Fiat Shamir transcript. Everything the verifier relies on has to be added
 * before the challenge which depends on it is computed, otherwise a prover
 * can choose that value after seeing the challenge and forge proofs.
 */
class Transcript {

    /**
     * Start a transcript which is bound to the statement being proven
     *
     * @param V {Point} pedersen commitment for which the range is proven
     * @param up {BigInt} upper bound of the range (exponent of 2)
     * @param blindGen {Point} blinding factor generator
     * @param valueGen {Point} value generator
     * @return {Transcript}
     */
    static forStatement(V, up, blindGen, valueGen) {
        const t = new Transcript();
        t.addScalar(BigInt(up));
        t.addPoint(blindGen);
        t.addPoint(valueGen);
        t.addPoint(V);
        return t;
    }

    constructor() {
        this.elems = [];
    }

    clone() {
        const t = new Transcript();
        t.elems = this.elems.slice();
        return t;
    }

    /**
     * @param p {Point}
     */
    addPoint(p) {
        this.elems.push(p.encode('hex'));
    }

    /**
     * @param s {BigInt}
     */
    addScalar(s) {
        this.elems.push(s.toString(16).padStart(64, '0'));
    }

    /**
     * Serialize the transcript to
     * a hex decoded string
     *
     * @return {string}
     */
    toString() {
        if( this.elems.length === 0 ) {
            throw new Error("Can't serialize empty transcript");
        }
        return this.elems.join('');
    }
}

module.exports = Transcript;
