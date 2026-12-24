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
  "A": "04a0be830bd12dd3a8ac2c31f2ea97ae5cdc5f34fd96569cd2d5ad0afb2f2b5f2ca091de98a5bbbe4f205c953d84876c248ba08fb0730e624b9e7ffa0462f86374",
  "S": "0464aa436f333a151b4635098f326a3e0ab2f96ef92e7a9445310cc5ad25255d9ea32c6e610922da803b5e6d98016c961c95e9631b834ce96eef8f74bc9333781c",
  "T1": "04ac0cb0c2d3a8be156f614c6f17a5f1711bdc670dc24a0e9faa5d7a7a26d2486c0bfe6a3de585b6f62f0a65168e729df7cbb20604354a3c98c55468dd64c6a693",
  "T2": "043659c86c8ec8d15435b8e35bc846aaf8431abeb80efe72ffb4cc7c85bf7b9fff63137736fa82db3ee2c132b2315b512c288fcfb07ba97ac608f41f8ae8083122",
  "dot": "0x2892503dba9b5e0fd4f3f00ba385b56723635eb03f55e791ff29af667c1609fb",
  "taux": "0x26041802e538461fa723ee9829deee56b46a0f6e8619b5768b139a37ad16a70c",
  "mu": "0xfdf68f042050c798d1ae3f7ad820cfcde392b6a3435b6679b4980a241c9a2c7e",
  "a0": "0x25baaba0b20722872cee91d91803261b259feffb08dadf64828b5450bdcd5d8d",
  "b0": "0x7a132a74ca99144f211af982f535cef6270b879883ce1b0951fbfd141a2aeaa0",
  "a1": "0x22033c7fd0164f8aa41e965092aa0fc3a7b6d119bfec532b32dcebccf7299fae",
  "b1": "0x6722435851f2d585a1452b3c0a8a912a462bc34da3ca50072c707febf0b89590",
  "ind": [
    {
      "L": "047ad20251fb517a3336bc171dda6364ddcaa62dd090e5d6c2642b9a3359ede940304ccbf618a274b1708a96617c5ebbf6e89a9ba20e14c8383c0cdcad26606822",
      "R": "04479cf16c8e00b82cbaccde2f77fd188d50829a44892400b62852d803e9705080c224dfc64f76e00ab26e813c90e322d8912648a5996d057dc0703998c8ce9eb8"
    },
    {
      "L": "04a8e1ff0680c99e6d6ef0482efd71f0945ae6ac7d49f75c57ba22d354208fa35ec9272332c7c7f81c3beaf4ca0b6461bb6cdee00d06d1de6338a77ad0909d7826",
      "R": "044005b6be7e25f236957b19077e84b99521dca98444410f72e1e14a972766b93dcc727e357b7a0b06c29537aa619e8c126abc988fb659b9c5cd543c17f50c980d"
    },
    {
      "L": "045b7b24660aa152e01c07ff5e9dfd3946008d9bab2d0ac5cf43ffb6d8f110a61d6fec73fdaa7b16d7c08878b7a732cda4f4246d87cbd150e3009a56af77f302d4",
      "R": "045c724343b2edae34b3a3414d631f7137e6514252490ac7de356c6665832fb2150a8fe0d8596e4dd8eb6be589850d04176108dec0a7041e69702e556a30aabc6c"
    },
    {
      "L": "04447cdd7bd10571c6eddc7e2751d1907c2f37af707a03abb46f620e0a8f198eb9b0ee480204bb3abd797a8989369aa77a3ad5c64d5e346461abe63f24359b626d",
      "R": "04bb6b3834b81953b9903499e13ad24c7a67f070b906bb0814f1bc59c4760351131a23e10da61abeac618e4f7fa25828c0154504f962878aa1109273edd47bbed1"
    },
    {
      "L": "0432d10f2d7f9d6aac9af3d6f4a3807a0d0d9bea84b8d237a03086184836ca7c7f63e1876eb2949e0055c74249ccca144113659b3fafbea4a0f0e8190de19aca2e",
      "R": "0409066e22f5b6e584ecdea006fbec0cb1bf0b8d59ee0a454d3c47bd2ccda6f9038ac01e992d1417ab697a9b207c14c1db2b0cbf3990049a49c4afe732125844aa"
    }
  ],
  "order": "0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"
}
Valid proof
```

### Compatibility with secp256k1-zkp and Grin

Compressed proofs use the same format as [secp256k1-zkp](https://github.com/mimblewimble/secp256k1-zkp) (see [PROOF_FORMAT.md](PROOF_FORMAT.md)).
Grin uses `H` as generator for the value and `G` for the blinding factor, so they have to be swapped:

```javascript
// Verify a proof of a Grin output
const V = ProofUtils.decodeCommitment(output.commit);
const prf = CompressedProofs.fromByteString(output.proof);
console.log(prf.verify(V, 0n, 64n, G, H) ? 'Valid proof' : 'Invalid Proof');

// Create a proof which can be verified by secp256k1-zkp
const V2 = ProofUtils.getPedersenCommitment(a, x, secp256k1.n, G, H);
const prf2 = ProofFactory.computeBulletproof(a, x, V2, H, G, 0n, 64n, secp256k1.n, false).compressProof(V2, G, H);
console.log(ProofUtils.encodeCommitment(V2), prf2.toBytes());
```

Not supported are proofs for multiple commitments, a minimum value or extra committed data, and recovering the value from a proof (rewind).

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

