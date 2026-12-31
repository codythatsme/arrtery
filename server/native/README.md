# native

SQLite, libcurl, disk access and [streaming archive primitives](digest/vendor/README.md) live here behind services. Password hashing, signatures and request authentication also use Blood's AWS-LC provider. The archive adapter links the same pinned library and uses BLAKE2sp for RAR checksums.

| | Service | Layers |
|---|---|---|
| [`db.blood`](db.blood) | `native.Db` | `Db.Open(path, …)`, and `Db.Memory` for tests |
| [`web.blood`](web.blood) | `arrtery.Web` | `Curl(reach, trust)`. Extensions test against `arrtery.Web.Canned([…])` |
| [`disk.blood`](disk.blood) | `native.Disk` | `Disk.Real`, and `Disk.Mock(folder)` for tests |
| [`tcp.blood`](tcp.blood) | `arrtery.Tcp` | `TcpClient(reach, trust)`. Engines test against `arrtery.Tcp.Canned([…])` |
| [`work_folders.blood`](work_folders.blood) | `arrtery.Workspace` | `WorkspaceFolders(home, work)`. Engines test against `arrtery.Workspace.Mock(disk)` |

## Using it

```blood
// package.blood
Dep { name: "native", caps: [.Clock, .Fs], allow_ffi: true }
Dep { name: "sql", source: .Blood, caps: [.Clock] }       // for sql"…" and @derive(sql.Row)
```

`main` and every test provide the C functions first, and the layers inside:

```blood
provide { std.tasks.PoolTasks, native.C } {
    provide { native.Db.Open("/data/arrtery.db", .{}), native.Curl(reach, ""), native.Disk.Real } { … }
}
```

Blood lets only `main` and tests do this. A package that does it in a helper function needs `ffi: Ffi {}` in its own `package.blood` as well.

## The database

A query is `sql"…"` with its values in it, and a row is a struct with `@derive(sql.Row)`. Both come from Blood's [`pkg/sql`](https://github.com/anomalyco/blood/tree/v0.0.28/pkg/sql), which is plain Blood. Its `sql.Db` service is not used: its errors carry no words, and cannot tell a full disk from a typing mistake.

```blood
@derive(sql.Row) struct Film { id: i64, name: str, year: Option<u32> }

let all = native.rows<Film>(sql"SELECT id, name, year FROM films WHERE year > $year")?
let n = native.value<u64>(sql"SELECT count(*) FROM films")?
let id = native.write { mut tx =>
    let id = tx.run(sql"INSERT INTO films(name) VALUES ($name)")?.id
    tx.run(sql"INSERT INTO news(said) VALUES (${"$name was added"})")?
    id
}?
```

- `rows`, `one`, `first`, `value` and `column` read on their own connections and never wait for a write. `run` is one change by itself. `write` is several or none. `read` is several questions with one answer behind them.
- Inside a transaction, ask through its `tx`. Asking beside it does not see what it changed; a second `write` in there waits for itself and fails as `Busy` after ten seconds.
- `write` returns what its last line gives, so a last line like `tx.run(…)?` makes it a `Done`. Write `let _ =` in front when nobody wants it.
- A list goes in as `sql"… WHERE id IN ${sql.list(ids)}"`. An empty list is `Wrong`, so check first.
- What was written stays written: a crash, SIGKILL or a power cut takes back nothing that `run` or `write` came back from, as long as the disk does not lie about having stored it. A write waits for the disk because of that, some milliseconds each, so put what belongs together into one `write`.
- `NaN` is stored as NULL. That is SQLite's doing.

## Requests

`Reach.OnlyThisMachine` is for development builds: `Reach.of(development, allowed)` with `ARRTERY_ALLOW_REAL` decides. It is checked against the address each connection is really made to. A call takes up to `wait_ms`, and lets others work while it waits; `native.hang_up()` ends them all when arrtery stops. With a libcurl older than 7.87, and of the systems below only Ubuntu 22.04 has one, a request that is given up while a name is still being looked up waits for the end of that, and keeps its thread meanwhile. That is as long as the system goes on asking its name server, half a minute or so. A server of one's own, whose certificate nobody vouches for, can be known by its key instead: `trust: .Own` has the problem say its fingerprint, and `.Key { print }` then believes whoever holds that key and nobody else. The key is compared before anything is said. The caller may not set `Host`, `Content-Length`, `Transfer-Encoding`, `Connection`, `Accept-Encoding` or `Expect`; they are dropped. A body has no `Content-Type` unless one is given.

## TCP and work folders

For engines, which fetch by themselves. `Tcp` gives connections, each of them one that stays open, protected by TLS or not. It goes through libcurl as well, so certificates, `Reach`, `Trust` and `hang_up` mean the same as for a request, and a problem has the same words. A call to C that waits keeps a processor from everybody else, and two of those are enough to stop a small server. So nothing in `c/web.c` and `c/line.c` waits, but for the certificate of a news server that was not believed: `web.blood` and `tcp.blood` ask them for what is there and wait with Blood's own `Poll`, which lends its place to others and ends when the task is cancelled. For the same reason the workspace uses Blood's file calls and not `c/disk.c`.

A Mac allows 256 open files, and a connection takes up to four. The first connection raises that to 1024.

## Building

| | Needs |
|---|---|
| macOS, arm64 | The command line tools. libcurl is part of the system. |
| Debian 12 and newer, Ubuntu 22.04 and newer; x86-64 and arm64 | To build: `clang libc6-dev libcurl4-openssl-dev`. To run: `ca-certificates` and `libcurl4`, called `libcurl4t64` from Debian 13 and Ubuntu 24.04 on. |

Blood wants clang 16 or newer. On Debian 12 the package is `clang-16`; Ubuntu 22.04 has none that new, so take it from [apt.llvm.org](https://apt.llvm.org).

`-lcurl` is the only thing linked, on every system. SQLite is compiled from [`vendor/`](vendor/README.md) with the settings in [`c/sqlite.c`](c/sqlite.c).

## Tests

```sh
blood test native                     # needs node and openssl for the website in site/
node server/native/kill/kill.ts       # kills a writing process 40 times
node server/native/vendor/check.ts   # is the SQLite here the published one
```

On Linux `/dev/shm` serves as the second disk for the copying tests. On a Mac that test does nothing unless `ARRTERY_OTHER_DISK` names a folder on another disk; `disk_tests.blood` says how to make one.
