#!/usr/bin/env python3
"""Copy the browser screenshots into the README after running ./dev ui."""
from pathlib import Path
from shutil import copyfile

HERE = Path(__file__).resolve().parent
DRAWN = HERE.parent.parent / "out" / "ui"

copyfile(DRAWN / "browser-desktop-dark-overview.png", HERE / "home.png")
copyfile(DRAWN / "browser-phone-light-find-show-tvmaze%3A900044.png", HERE / "ask.png")
