"""Write and read back the database prepared by ./dev freeze."""
import sqlite3
import sys

import schemas

FILE = schemas.ROOT / schemas.FOLDER / "{}.sql".format(schemas.number())
HOME = "/srv/arrtery"


def written(db, folder):
    """All of it as SQL. The numbers in front are what arrtery knows its own database by."""
    pragma = lambda name: db.execute("PRAGMA " + name).fetchone()[0]
    # What SQLite counts for itself is not arrtery's, and nothing may begin or end a transaction: an upgrade is one.
    lines = [line for line in db.iterdump() if "sqlite_stat1" not in line and "sqlite_schema" not in line and line not in ("BEGIN TRANSACTION;", "COMMIT;")]
    return "PRAGMA application_id = {};\nPRAGMA user_version = {};\n{}\n".format(pragma("application_id"), pragma("user_version"), "\n".join(lines).replace(folder, HOME))


def freeze(path, folder):
    since = schemas.released(schemas.ROOT).get(FILE.name)
    if since:
        sys.exit("The schema {} was released with {} and stays as it is.".format(schemas.number(), since))
    db = sqlite3.connect("file:{}?mode=ro".format(path), uri=True)
    if db.execute("PRAGMA user_version").fetchone()[0] != schemas.number():
        sys.exit("The database does not have the expected schema number")
    tables = [r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
    empty = [t for t in tables if not db.execute('SELECT 1 FROM "{}" LIMIT 1'.format(t)).fetchone()]
    if len(empty) * 2 >= len(tables):
        sys.exit("Too many empty tables: {}".format(", ".join(empty)))
    text = written(db, folder)
    db.close()
    again = sqlite3.connect(":memory:")
    again.executescript(text)
    if written(again, folder) != text:
        sys.exit("Reading the schema back changed it")
    again.close()
    FILE.parent.mkdir(parents=True, exist_ok=True)
    FILE.write_text(text)
    print("= {}, {} KB".format(FILE.relative_to(schemas.ROOT), len(text) // 1000))


if __name__ == "__main__":
    freeze(*sys.argv[1:])
