#!/usr/bin/env python3
"""The two pictures in the README, from what `./dev ui` drew of the example data. It wants Pillow.

    ./dev ui && python3 assets/screens/make.py
"""
import pathlib

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
DRAWN = HERE.parent.parent / "out" / "ui"

for name, scene, wide in (("home", "home-one-watching.desk.dark", 1280), ("ask", "found-show.phone.light", 585)):
    picture = Image.open(DRAWN / (scene + ".png")).convert("RGB")
    picture = picture.resize((wide, round(picture.height * wide / picture.width)), Image.LANCZOS)
    picture.save(HERE / (name + ".webp"), quality=86, method=6)
    print(name, picture.size, (HERE / (name + ".webp")).stat().st_size)
