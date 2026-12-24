const BigIntVector = require('./BigIntVector');
const Maths = require('./Maths');
const Transcript = require('./Transcript');
const Utils = require('./Utils');
const constants = require('./Constants');

class ProofUtils {

    /**
     * Recompute the challenges y, z and x of a proof via Fiat Shamir
     *
     * @param proof {RangeProof} proof containing A, S, T1 and T2
     * @param V {Point} pedersen commitment for which the range is proven
     * @param up {BigInt} upper bound of the range (exponent of 2)
     * @param blindGen {Point} blinding factor generator
     * @param valueGen {Point} value generator
     * @return {{T: Transcript, y: BigInt, z: BigInt, x: BigInt}} T can be used to derive further challenges
     */
    static getChallenges(proof, V, up, blindGen, valueGen) {
        const T = Transcript.forStatement(V, up, blindGen, valueGen);
        T.addPoint(proof.A);
        T.addPoint(proof.S);
        const y = Utils.getFiatShamirChallengeTranscript(T, proof.order);
        const z = Utils.getFiatShamirChallengeTranscript(T, proof.order);
        T.addPoint(proof.T1);
        T.addPoint(proof.T2);
        const x = Utils.getFiatShamirChallengeTranscript(T, proof.order);
        return { T, y, z, x };
    }

    /**
     * Get the challenge w used in the inner product proof. The openings
     * have to be fixed before w is known.
     *
     * @param T {Transcript} transcript returned by getChallenges
     * @param proof {RangeProof}
     * @return {BigInt}
     */
    static getInnerProductChallenge(T, proof) {
        T.addScalar(proof.dot);
        T.addScalar(proof.taux);
        T.addScalar(proof.mu);
        return Utils.getFiatShamirChallengeTranscript(T, proof.order);
    }

    /**
     * Check the parts of a (possibly malicious) proof which the
     * verification equations take for granted
     *
     * @param proof {RangeProof}
     * @param points {Point[]} all points contained in the proof
     * @return {boolean}
     */
    static isWellFormed(proof, points) {
        // The order is part of the serialized proof, so it can't be trusted
        return proof.order === constants.secp256k1.n &&
            points.every((p) => !p.isInfinity() && p.validate());
    }

    /**
     * Function delta which can be computed from all
     * non secret terms
     *
     * @param yn {Vector} vector of challenge param y^order
     * @param z {BigInt} challenge param z
     * @param mod {BigInt|boolean} if set it the result will be
     *                             modulos mod
     * @return {BigInt} result of computation
     */
    static delta(yn, z, mod=false) {
        if( mod && typeof mod !== 'bigint' ) {
            throw new Error("Please supply bigint as mod parameter");
        }
        const ones = BigIntVector.getVectorWithOnlyScalar(1n, yn.length(), mod);
        const twopown = BigIntVector.getVectorToPowerN(2n, BigInt(yn.length(), mod));
        const left = (z - z ** 2n) * ones.multVectorToScalar(yn);
        const right = z ** 3n * ones.multVectorToScalar(twopown);
        const result = left - right;
        if( mod ) { return Maths.mod(result, mod); }
        return result;
    }
}

module.exports = ProofUtils;