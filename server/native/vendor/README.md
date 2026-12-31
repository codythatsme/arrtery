# SQLite

`sqlite3.c` and `sqlite3.h` as published, unchanged. SQLite is in the public domain.

| | |
|---|---|
| Version | 3.55.0, 2026-12-07 |
| From | https://sqlite.org/2026/sqlite-amalgamation-3550000.zip |
| SHA3-256 of the zip | `d1ae05ff834bde94ce8d795034d3727ea12fae09711b96703539ba580b824214` |
| SHA3-256 of `sqlite3.c` | `0ec0baba5c3f7d2a1b50193495f90d4336bf218d7d10ee29af0c7dedf16d3156` |

Both sums are published by SQLite, on its [download page](https://sqlite.org/download.html) and in its [release notes](https://sqlite.org/changes.html). `node server/native/vendor/check.ts` compares the file here with the second one.

To move to a newer version: replace both files, change this table, `check.ts` and the number in `db_tests.blood`, then run the tests and `node server/native/kill/kill.ts`. How it is built is in [`../c/sqlite.c`](../c/sqlite.c).
