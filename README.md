# bulletproof-js

[![Coverage Status](https://coveralls.io/repos/github/jafalter/bulletproof-js/badge.svg?branch=jafalter-patch-1)](https://coveralls.io/github/jafalter/bulletproof-js?branch=jafalter-patch-1)

> **Security warning:** All versions before the fix of [#14](https://github.com/jafalter/bulletproof-js/issues/14),
> including the ones released on npm up to 1.0.7, are insecure. Anyone can forge range proofs which those versions accept.
> Proofs created with them are not accepted anymore and have to be created again.

This library is a pure Javascript implementation of the [Bulletproof range proof](https://eprint.iacr.org/2017/1066.pdf) protocol on the 
secp256k1 curve using the [elliptic](https://www.npmjs.com/package/elliptic) libraray.
It was initially implemented as a university project at TU Vienna and has been made public after the project was finished.
Please note that this library is not battle-tested yet, and you should only use it after careful review.
For randomness [bigint-crypto-utils](bigint-crypto-utils) is used. You should be able to use this
library in any [Webview or Browser supporting BigInts](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt#Browser_compatibility) and Node.js (>=10.4.0) 

Contribution and code reviews are always welcome.  

Current open points:
* Getting the proofs compatible with other
 implementations ([secp2561-zkp](https://github.com/mimblewimble/secp256k1-zkp/blob/master/libsecp256k1.pc.in))
* Implementing optimization on verifier side
* Support for other curves
* Adding capabilities of creating proofs for arbitraray ranges. (Currently only 0 - n-1 supported)
* Mulitparty proof computation

If you are looking for a highly efficient implementation, this library might not be for you. 
Implementations in other languages such as Rust, Java or C will always be much more efficient than a Javascript implementation. 
Also, I focused on readable code over performance. For instance, Javascript BigInt is used for all computations, 
slowing down the code, but also making it easier to understand and write. Furthermore there are some opitmizations on the
verifier side which I couldn't get to work yet, which is why verification is much slower compared to other
libraries then proof creation.

Here are the measurement and comparisons. I took measurements for bulletproof-js with an Intel Core i5-4690 3.5GHz on NodeJS 12. You can do them yourself executing the scripts
in the measurements folder. Comparisons are taken from [Dalek Rust Bulletproof implementation](https://doc-internal.dalek.rs/bulletproofs/notes/range_proof/index.html)

|                | proof creation (μs) | rel     | verification (μs) | rel     | curve        |
|----------------|---------------------|---------|-------------------|---------|--------------|
| dalek (avx2)   | 7300                | 1.00x   | 1040              | 1.00x   | ristretto255 |
| dalek (u64)    | 11300               | 1.54x   | 1490              | 1.43x   | ristretto255 |
| libsecp+endo   | 14300               | 1.96x   | 1900              | 1.83x   | secp256k1    |
| libsecp-endo   | 16800               | 2.30x   | 2080              | 2.00x   | secp256k1    |
| Monero         | 53300               | 7.30x   | 4810              | 4.63x   | ed25519      |
| bulletproof-js | 1195240             | 163.73x | 732170            | 704.00x | secp256k1    |


Special thanks to Pedro Moreno Sanchez heavily assisting me with learning the cryptography around the Bulletproof protocol. 

Thank you to the [Dalek team](https://dalek.rs/), their [Rust Bulletproof implementation](https://doc-internal.dalek.rs/bulletproofs/notes/range_proof/index.html), and it's excellent documentation assisted me heavily in learning and implementing the protocol.

## Usage

### Installation
```cmd
npm install --save bulletproof-js
```

There are two versions of Bulletproofs you can create, uncompressed and a compressed version.
The uncompressed version will just contain the two vectors not running the inner product proof protocol.
It will be faster to compute but it's size will be (3 scalar + [4 + 2n] commitments).
The size of the compressed version in contrast is only (5 scalar + [4 + log(n)] commitments)

### Proof Creation and Verification
```javascript
const bulletproofs = require('bulletproof-js');
const EC = require('elliptic').ec;
const cryptoutils = require('bigint-crypto-utils');

const ProofFactory = bulletproofs.ProofFactory;
const ProofUtils = bulletproofs.ProofUtils;
const constants = bulletproofs.Constants;
const secp256k1 = constants.secp256k1;
const ec = new EC('secp256k1');

// Random blinding factor
const x = cryptoutils.randBetween(secp256k1.n);

// Amount to which we commit
const a = 25003n;

// Lower and upper bound of range proof (this will be treated as exponents of 2)
const low = 0n;
const upper = 64n;

// Generator
const G = ec.g;
// Orthogonal Generator
const H = constants.gens.H;
// Pedersen Commitment to our amount
const V = ProofUtils.getPedersenCommitment(a, x, secp256k1.n, H);

// Compute an uncompressed proof first. Note the last parameter will switch off asserts improving performance
const uncompr_proof = ProofFactory.computeBulletproof(a, x, V, G, H, low, upper, secp256k1.n, false);
// Compress proof using the inner product protocol
const compr_proof = uncompr_proof.compressProof(V);

// Proofs can be serialized and deserialized to and from JSON.
console.log(compr_proof.toJson(true));
// Verify a proof calling the verify function on the proof object (works on both uncompressed and compressed version)
console.log(compr_proof.verify(V, low, upper) ? 'Valid proof' : 'Invalid Proof');
```
Execution output:
```
{
  "A": "041cef0f3c86a6a9e4360165d8f273f63da6fd65e1f86fc7dc7d12ef1a872a3186434840f4fceff49f43239d0566dc4e93f92f7535feb32f7881d7af61b2f1b472",
  "S": "04d8b5ed31e5b8680a84589875a24eccbb26d8e922111ef548d9d63c018502d9954bf144a7ed5ebab8776534ced9b6da2cc7920addd9d863e754e782563e063b28",
  "T1": "0442997e83f3a921afce556f607432490bc5372016b4e5941c76e6424809fe7a2c6f760ff52cd7f46b9b4321a818cc35c1519f50911657c18bd4760111c64df261",
  "T2": "04f33f66b6c21ed3f43d81a34dba3ce1e7210c4511ba453bc1863fb66ab5f6170eb9ed835b35004c9b81e594baeeca2a3adf003d62a83111b5607ffc074d30f6d6",
  "dot": "0xed16f76e21ec4f1b21008ca5aeec50169ecfe3f3ce5c81cb58715ce29c534692",
  "taux": "0x4a749f68261a84f6f051a7bb183a502c61d4a8693c0099ec081dd860594d4ab0",
  "mu": "0xb6f0d094e4393b559234d17223faf17663a444449c65c9e6a51fc34286df84be",
  "a0": "0x8d9c8943177a0949f47d9df55162a3ae750bc5a0b551f27c611d04a2ef275cb3",
  "b0": "0xeda7797a7851433e187fc522727294c78691c4d43b5bec56ade2ea4970f99c9f",
  "a1": "0x3542706495e60a697fe72d3b77be19a1697dc043264aa1adde5f5101ea11a77a",
  "b1": "0xc4823f051187a74b6fc5337ab86bee4c909147efa8429671bfb7dc7fb39d5fbe",
  "ind": [
    {
      "L": "046a574869656b06aa23b9dc43429bb54955ef7609ff95876e336b90b6a87e1b125220aa10d8ec08b6c9d366ec8795cd17536c03811b3613beae15d8ea067f03a7",
      "R": "04a046038dba058bbdad9434ddd32bc998a3221c490d4c84579dac927a45a84706489ee41856b1c205947602638389bd5d5c9fb8c5a089ac782d2ffa5d280bc9b7"
    },
    {
      "L": "04a66efd7277d609d39e33ea69571aeee83e5e75cf05816462162e743c5db8421a58718a0404f6cf2af88fbbc7031dbc5203b71017ee2a58a4111fa6e59b49f5f4",
      "R": "049be0c97a723296b1f43886392558ad0c07ebcc7f9e657c4c9ef76b76618e6bdb9fe2fc809cf5d2676869703b7e6ccfb75b3ebd93b971b9d8a0c3442d168484ed"
    },
    {
      "L": "045360d8afbf4395ff3f85e6273d8e5a8190b74ccefa3e73c9f82f51cf6cb22cf79482ee5725744ccfaedbef0eae98c72afc82416e7474b6a2ffdf9b2aa1be5d79",
      "R": "042da9ba57318dbd0e40d41d65a87744359d1db63c9e6d882ae2a2a0489a9f21b702c86c5f8f8d66ea52a38fbf6caa63de3110f355568c09f8456cada759b2a8fc"
    },
    {
      "L": "0444f9f1e80cbb3437e1861af9b5b0c65de1b4ab6927bceb992a96e6e440b9ac51fe28006325e2d6a9816b849db3e2c7510a5d6f0ececa01070af76795ba6ec55d",
      "R": "047a0f0db388660ba1c7b1419e12b1f6fab08fd9ed0644fac4fda44cd7e05447ef250d588404eaf46a526743fde2850644055210cc8bce164be863dc809b979833"
    },
    {
      "L": "045b18202455cae3ae146ba68e454e3bc91dc0b9ca5316e10c221390a76f5b223ff5d06ea8154b125dbfd5e4b23aa5dbf0b1af2df5b709472543d39981287ba02d",
      "R": "048d3928eea2f404de8cf01a7c3ffa645d517e759fcc02c9c7af30659ec82b280933acb4d18b4091d5bffe7536a864c8e60c902458a86907a1ac29f6d0be3c0aae"
    }
  ],
  "order": "0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"
}
Valid proof
```

### Deserializing from JSON string

```javascript
const bulletproof = require('bulletproof-js');
const fs = require('fs');

const CompressedProofs = bulletproof.CompressedProofs;

const json = fs.readFileSync('./proof.json');
// V is the pedersen commitment the proof was created for, it is not part of the proof
const prf = CompressedProofs.fromJsonString(json);
console.log(prf.verify(V, 0n, 64n) ? 'Valid proof' : 'Invalid Proof');
```
Execution output:
```
Valid proof
```

