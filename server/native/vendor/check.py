#!/usr/bin/env python3
"""Is the SQLite here the one that was published?"""
import hashlib
import pathlib
import sys

PUBLISHED = "0ec0baba5c3f7d2a1b50193495f90d4336bf218d7d10ee29af0c7dedf16d3156"

found = hashlib.sha3_256((pathlib.Path(__file__).parent / "sqlite3.c").read_bytes()).hexdigest()
if found != PUBLISHED:
    sys.exit(f"vendor/sqlite3.c is not SQLite's: {found}")
print("= vendor/sqlite3.c is SQLite's own")
