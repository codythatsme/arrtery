---
status: accepted
---

# C SQLite and libcurl under Blood

Everything is Blood except two C libraries: SQLite for storage and libcurl for outgoing connections. Blood's own SQLite was found deleting rows it should not have in 0.0.19, and its TLS is unaudited and speaks only TLS 1.3. arrtery holds people's keys and the only record of their library, so both jobs go to code with decades of use.

Both sit behind services (`Db`, `arrtery.Web`), so they can be replaced when Blood's own are ready.
