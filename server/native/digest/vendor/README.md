The four BLAKE2 files are unmodified from [the reference implementation](https://github.com/BLAKE2/BLAKE2/tree/ed1974ea83433eba7b2d95c5dcd9ac33cb847913/ref), under CC0. RAR uses the parallel BLAKE2sp variant.

The AWS-LC and Argon2 notices come from the same 5.19.0-1 archives as Blood's crypto.awslc package. Keep the archive pins in sync with that package. Blood passes the native include path to each C package separately.

[MiniZip's crypt.h](https://github.com/madler/zlib/blob/99623ef7097352da7993ba614161fd6a311e046e/contrib/minizip/crypt.h) is unmodified from zlib 1.4. The reader uses its traditional ZIP decoder for interoperability. It receives a CRC-32 table from the caller and needs no system zlib headers.
