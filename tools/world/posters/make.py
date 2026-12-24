#!/usr/bin/env python3
"""Draw the posters of the pretend world. Run it after changing a drawing; the JPEGs are committed.

    tools/world/posters/make.py --font DIR/Inter-SemiBold.ttf [key …]

Everything is drawn here and in household.py from circles, lines and Inter (SIL Open Font License), so there is nothing to credit.
A few titles have no poster on purpose: the app must look right without one.
"""
import base64
import math
import os
import pathlib
import random
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent.parent)]
import fetch                                    # noqa: E402
from world.catalogue import Catalogue           # noqa: E402
from world.posters.household import HOUSEHOLD   # noqa: E402

W, H = 500, 750
WITHOUT = {"paper-astronaut", "nowhere-street", "winter-timetable", "marrow-contest", "captain-umbrella"}


def c(x, y, r, fill, more=""):
    return '<circle cx="{:.1f}" cy="{:.1f}" r="{:.1f}" fill="{}" {}/>'.format(x, y, r, fill, more)


def r(x, y, w, h, fill, more=""):
    return '<rect x="{:.1f}" y="{:.1f}" width="{:.1f}" height="{:.1f}" fill="{}" {}/>'.format(x, y, w, h, fill, more)


def p(d, fill="none", more=""):
    return '<path d="{}" fill="{}" {}/>'.format(d, fill, more)


def line(d, colour, width, more=""):
    return p(d, "none", 'stroke="{}" stroke-width="{}" stroke-linecap="round" stroke-linejoin="round" {}'.format(colour, width, more))


def poly(points, fill, more=""):
    return '<polygon points="{}" fill="{}" {}/>'.format(" ".join("{:.1f},{:.1f}".format(*q) for q in points), fill, more)


def wave(y, high, long, fill, shift=0):
    d = "M{} {}".format(-long + shift, y)
    for i in range(int(W / long) + 4):
        d += " q{} {} {} 0 t{} 0".format(long / 4, -high, long / 2, long / 2)
    return p(d + " V{} H-200 Z".format(H), fill)


def stars(n, seed, low=0, high=500, colour="#fff"):
    luck = random.Random(seed)
    return "".join(c(luck.uniform(0, W), luck.uniform(low, high), luck.choice([.8, 1.1, 1.6, 2.2]), colour, 'opacity="{:.2f}"'.format(luck.uniform(.3, .95))) for _ in range(n))


def fade(ident, a, b, more='x1="0" y1="0" x2="0" y2="1"'):
    return '<linearGradient id="{}" {}><stop offset="0" stop-color="{}"/><stop offset="1" stop-color="{}"/></linearGradient>'.format(ident, more, a, b)


def lighthouse():
    beam = poly([(250, 208), (620, 60), (620, 330)], "#ffd966", 'opacity=".9"') + poly([(250, 208), (-120, 90), (-120, 300)], "#ffd966", 'opacity=".25"')
    tower = poly([(212, 240), (288, 240), (316, 600), (184, 600)], "#f4efe6") + "".join(poly([(212 - i * 2.35 * 10 / 12, 240 + i * 30), (288 + i * 2.35 * 10 / 12, 240 + i * 30), (290.5 + i * 2.35 * 10 / 12, 270 + i * 30), (209.5 - i * 2.35 * 10 / 12, 270 + i * 30)], "#d64545") for i in range(1, 12, 2))
    return "#15304b", "#f4efe6", "bottom", beam + tower + r(222, 180, 56, 60, "#ffe9a8") + p("M214 180 L250 140 L286 180 Z", "#d64545") + r(206, 236, 88, 10, "#0c1d2e") + p("M0 600 Q120 560 250 590 T500 575 V750 H0Z", "#0c1d2e")


def engines():
    out = "".join(c(110 + i % 3 * 140, 130 + i // 3 * 140, 56, "none", 'stroke="#3b4756" stroke-width="10"') + c(110 + i % 3 * 140, 130 + i // 3 * 140, 34, "none", 'stroke="#2a333e" stroke-width="6"') + c(110 + i % 3 * 140, 130 + i // 3 * 140, 8, "#3b4756") for i in range(9))
    return "#11161c", "#dfe7ef", "bottom", out + c(250, 270, 56, "none", 'stroke="#ff7a45" stroke-width="10"') + c(250, 270, 34, "none", 'stroke="#ff7a45" stroke-width="6"') + c(250, 270, 12, "#ffd0b5")


def marrow():
    leaf = "".join('<ellipse cx="190" cy="300" rx="{}" ry="190" fill="none" stroke="#3f7d3a" stroke-width="7"/>'.format(x) for x in (22, 55))
    tin = r(270, 260, 150, 200, "#b9c3c9") + '<ellipse cx="345" cy="260" rx="75" ry="20" fill="#dfe6ea"/><ellipse cx="345" cy="460" rx="75" ry="20" fill="#98a4ab"/>' + r(270, 310, 150, 100, "#d6492f") + c(345, 360, 30, "#f2c14e")
    return "#f2c14e", "#23391f", "bottom", '<g transform="rotate(-24 190 300)"><ellipse cx="190" cy="300" rx="82" ry="190" fill="#5aa04f"/>' + leaf + p("M176 112 Q190 70 220 74", "none", 'stroke="#3f5f2c" stroke-width="14" stroke-linecap="round"') + "</g>" + tin


def ice():
    roof = "".join(poly([(20 + i * 92, 440), (20 + i * 92, 360), (112 + i * 92, 440)], "#2f5d7c") for i in range(5))
    smoke = "".join(c(92 + 6 * math.sin(i), 300 - i * 24, 10 + i * 3.2, "#fff", 'opacity="{:.2f}"'.format(.95 - i * .07)) for i in range(10))
    return "#bfe3ef", "#17374d", "bottom", stars(90, "ice", 0, 520) + smoke + r(76, 300, 34, 150, "#23475f") + r(20, 440, 460, 120, "#23475f") + roof + "".join(r(44 + i * 62, 476, 32, 44, "#ffe08a" if i in (2, 5) else "#3a6b8a") for i in range(7)) + p("M0 560 Q250 530 500 560 V750 H0Z", "#eef9fc")


def sweep():
    roofs = p("M0 520 L90 440 L170 510 L260 420 L360 520 L430 460 L500 520 V750 H0Z", "#2b1b3d")
    pots = "".join(r(x, y, 30, 80, "#1d122b") + r(x - 5, y - 8, 40, 12, "#1d122b") for x, y in ((74, 370), (244, 350), (415, 400)))
    man = c(259, 250, 13, "#1d122b") + r(250, 262, 18, 46, "#1d122b", 'rx="6"') + line("M250 340 L255 305 M268 340 L263 305 M266 272 L300 226", "#1d122b", 7) + "".join(line("M300 226 l{:.1f} {:.1f}".format(20 * math.cos(a / 8 * math.pi * 2), 20 * math.sin(a / 8 * math.pi * 2)), "#1d122b", 3) for a in range(8))
    return ("#ff8a5c", "#8a3f78"), "#ffe6cf", "bottom", c(340, 250, 120, "#ffd27a") + man + pots + roofs


def whale():
    body = p("M60 330 Q90 190 260 200 Q420 210 440 330 Q470 300 500 250 Q490 340 450 380 Q380 460 240 450 Q90 440 60 330Z", "#0f4c5c") + p("M70 350 Q150 440 300 440 Q200 460 130 420 Q80 390 70 350Z", "#e8f1f2") + c(130, 315, 7, "#e8f1f2")
    letter = '<g transform="rotate(-8 250 110)">' + r(190, 70, 120, 80, "#fff7e6") + line("M190 70 L250 118 L310 70", "#e4572e", 5) + "</g>"
    return ("#9fd8cb", "#2d7d8f"), "#ffffff", "bottom", letter + line("M230 196 Q230 170 245 158 M230 196 Q222 172 208 165", "#e8f1f2", 6) + body + wave(470, 22, 150, "#1b6675") + wave(510, 22, 170, "#134e5b", 40)


def moons():
    houses = "".join(poly([(x, 560), (x, y), (x + w / 2, y - 40), (x + w, y), (x + w, 560)], "#0b1f1c") + r(x + w / 2 - 7, y + 22, 14, 20, "#f6d365" if x % 3 else "#27463f") for x, y, w in ((0, 480, 70), (70, 450, 60), (130, 490, 80), (210, 440, 70), (280, 480, 76), (356, 455, 64), (420, 470, 80)))
    return ("#0f3d3e", "#e2a76f"), "#fdf3e1", "bottom", stars(70, "moons", 0, 380) + c(180, 190, 92, "#fdf3e1") + c(150, 170, 14, "#e6d6b8") + c(205, 225, 20, "#e6d6b8") + c(350, 270, 52, "#f08a5d") + c(338, 258, 8, "#d8734a") + houses + r(0, 555, W, 200, "#0b1f1c")


def thursdays():
    colours = ["#e76f51", "#2a9d8f", "#e9c46a", None, "#264653", "#f4a261", "#8ab17d"]
    out = "".join(r(48 + d * 59, 90 + w * 74, 48, 62, colours[d], 'rx="6"') if colours[d] else r(50 + d * 59, 92 + w * 74, 44, 58, "none", 'rx="6" stroke="#cbbfae" stroke-width="2" stroke-dasharray="4 6"') for w in range(6) for d in range(7))
    return "#f7efe1", "#264653", "bottom", out


def containers():
    luck = random.Random("harbour")
    out = "".join(r(20 + x * 93, 90 + y * 56 + (0 if x % 2 else 0), 88, 51, luck.choice(["#34545c", "#3f6670", "#2b464d", "#4a7480"])) + "".join(line("M{} {} v35".format(32 + x * 93 + i * 11, 98 + y * 56), "#22383e", 2) for i in range(7)) for y in range(8) for x in range(5))
    return "#1c2e33", "#e9e4d8", "bottom", out + r(20 + 3 * 93, 90 + 4 * 56, 88, 51, "#ff8c42") + "".join(line("M{} {} v35".format(32 + 3 * 93 + i * 11, 98 + 4 * 56), "#c9601b", 2) for i in range(7))


def nine():
    glow = '<g fill="none" stroke="#ff2e4c" stroke-linecap="round" stroke-width="{}" opacity="{}"><circle cx="250" cy="230" r="112"/><path d="M362 230 Q362 420 220 470"/></g>'
    crane = line("M60 560 V150 H210 M60 190 L120 150 M60 560 h-30 M60 560 h40 M190 150 v60", "#5b6472", 6) + line("M440 560 V260 H320 M440 300 L390 260 M330 260 v50", "#3d4450", 6)
    return "#0a0b10", "#ffd5da", "bottom", crane + glow.format(46, .14) + glow.format(28, .3) + glow.format(12, 1) + "".join(r(0, 560 + i * 9, W, 2, "#ff2e4c", 'opacity="{:.2f}"'.format(.5 - i * .08)) for i in range(6))


def orchard():
    rows = "".join(r(60 + x * 95 - 3 + (y % 2) * 30, 130 + y * 80, 6, 40, "#6b4226") + c(60 + x * 95 + (y % 2) * 30, 120 + y * 80, 30, ["#7fb069", "#5b8e4b", "#a7c957"][(x + y) % 3]) + (c(66 + x * 95 + (y % 2) * 30, 126 + y * 80, 5, "#e63946") if (x * y) % 3 == 1 else "") for y in range(5) for x in range(-1, 6))
    rail = line("M-20 555 L520 527", "#7a6a58", 5) + line("M-20 582 L520 552", "#7a6a58", 5) + "".join(line("M{} {} l8 36".format(x, 551 - x * .052), "#a08c73", 6) for x in range(-10, 510, 26))
    return "#eef3d2", "#3a4a24", "bottom", rows + r(0, 518, W, 240, "#dbe6b0") + rail


def kilometres():
    road = poly([(236, 330), (264, 330), (470, 750), (30, 750)], "#3a2e39") + "".join(poly([(250 - s, y), (250 + s, y), (250 + s * 1.35, y + h), (250 - s * 1.35, y + h)], "#f4d35e") for s, y, h in ((1.5, 345, 14), (3, 380, 24), (5, 430, 36), (8, 500, 54)))
    bus = r(222, 280, 56, 50, "#f95738", 'rx="8"') + r(229, 288, 42, 18, "#fff3d6", 'rx="3"') + c(233, 331, 6, "#222") + c(267, 331, 6, "#222")
    return ("#ffcf56", "#ee6c4d"), "#ffffff", "bottom", c(250, 300, 130, "#fff0b8") + p("M0 330 L80 270 L150 325 L230 290 L330 330 L410 265 L500 330 V750 H0Z", "#c44536") + road + bus


def grandmother():
    scarf = "".join(p("M{} {} q100 60 300 10 l4 22 q-200 52 -306 -8 Z".format(98 - i, 300 + i * 20), col) for i, col in enumerate(["#e63946", "#f1faee", "#e63946", "#f1faee"]))
    gran = c(250, 520, 20, "#1d2b4f") + c(250, 498, 12, "#d9dde8") + p("M222 600 Q226 540 250 540 Q274 540 278 600Z", "#1d2b4f") + line("M272 552 L306 520", "#1d2b4f", 7)
    return ("#16213e", "#4c5b9a"), "#fff6d9", "bottom", stars(120, "gran") + c(250, 260, 160, "#fff1c1") + c(200, 190, 24, "#efdc9b") + c(320, 220, 15, "#efdc9b") + c(210, 250, 8, "#5d5431") + c(290, 250, 8, "#5d5431") + '<clipPath id="m"><circle cx="250" cy="260" r="160"/></clipPath><g clip-path="url(#m)">' + scarf + "</g>" + r(330, 370, 34, 90, "#e63946") + r(330, 390, 34, 18, "#f1faee") + r(330, 426, 34, 18, "#f1faee") + p("M0 600 Q250 560 500 600 V750 H0Z", "#0f1730") + gran


def thunder(a, b, twice):
    bolt = [(300, 40), (120, 330), (240, 330), (170, 590), (390, 260), (265, 260), (360, 40)]
    out = "".join(line("M-20 {} H520".format(y), b, 3, 'opacity=".18"') for y in range(30, 600, 22))
    if twice:
        out += poly([(x - 70, y + 10) for x, y in bolt], b, 'opacity=".35"') + poly([(x + 60, y - 10) for x, y in bolt], b)
    else:
        out += poly(bolt, b)
    return a, b, "bottom", out


def copper():
    feathers = "".join('<path d="M250 330 q{} {} {} {}" fill="none" stroke="{}" stroke-width="13" stroke-linecap="round"/>'.format(s * 60, -120 + i * 22, s * (210 - i * 8), -170 + i * 44, ["#e8a15b", "#c96f3b", "#a4502a"][i % 3]) for i in range(8) for s in (-1, 1))
    gear = "".join(r(-6, -44, 12, 18, "#ffd59a", 'transform="translate(250 340) rotate({})"'.format(a * 45)) for a in range(8)) + c(250, 340, 32, "#ffd59a") + c(250, 340, 13, "#12332c")
    return "#12332c", "#ffd59a", "bottom", feathers + p("M232 340 Q250 540 268 340Z", "#c96f3b") + p("M226 300 Q250 220 274 300Z", "#e8a15b") + c(250, 256, 17, "#e8a15b") + poly([(266, 252), (292, 258), (266, 264)], "#ffd59a") + gear


def ampersand():
    return "#ff8fa3", "#4a0d2b", "bottom", c(250, 300, 205, "#ffd6de") + '<text x="250" y="450" font-size="430" text-anchor="middle" fill="#4a0d2b">&amp;</text>' + line("M120 520 L380 520", "#4a0d2b", 6)


def kelp():
    luck, out = random.Random("kelp"), ""
    for i in range(11):
        x, col = 18 + i * 47, luck.choice(["#2f6f4f", "#3f8f5f", "#59a96a", "#1f5642"])
        d = "M{} 760".format(x) + "".join(" q{} -45 0 -90".format((26 if (k + i) % 2 else -26)) for k in range(5 + (i * 7 + 3) % 2))
        out += line(d, col, 10) + "".join('<ellipse cx="{}" cy="{}" rx="20" ry="7" fill="{}" transform="rotate({} {} {})"/>'.format(x + (20 if k % 2 else -20), 700 - k * 44, col, -28 if k % 2 else 28, x, 700 - k * 44) for k in range(9))
    return ("#7fd1c7", "#083d46"), "#eafcf5", "top", "".join(poly([(x, -10), (x + 40, -10), (x + 150, 760), (x - 60, 760)], "#ffffff", 'opacity=".09"') for x in (80, 220, 360)) + out


def lifts():
    arrow = lambda x, y, a, col: '<g transform="translate({} {}) rotate({})">'.format(x, y, a) + poly([(0, -78), (66, 0), (28, 0), (28, 78), (-28, 78), (-28, 0), (-66, 0)], col) + "</g>"
    return "#1d3557", "#f1faee", "bottom", r(40, 70, 200, 230, "#457b9d", 'rx="10"') + r(260, 70, 200, 230, "#e63946", 'rx="10"') + r(40, 320, 420, 210, "#f1c453", 'rx="10"') + arrow(140, 185, 0, "#f1faee") + arrow(360, 185, 180, "#f1faee") + arrow(250, 425, 52, "#1d3557")


def island():
    luck, out = random.Random("island"), ""
    for i in range(9):
        k = 190 - i * 20
        pts = [(250 + k * (1 + .16 * math.sin(3 * a + i * .2) + .1 * math.cos(5 * a)) * math.cos(a), 300 + k * .92 * (1 + .14 * math.cos(2 * a)) * math.sin(a)) for a in (j / 40 * 2 * math.pi for j in range(40))]
        out += poly(pts, ["#dcc79c", "#d3ba86"][i % 2] if i else "#e8dab8", 'stroke="#8d6b3a" stroke-width="1.6"')
    grid = "".join(line("M{} 0 V600".format(x), "#b8a47a", 1) for x in range(0, 501, 62)) + "".join(line("M0 {} H500".format(y), "#b8a47a", 1) for y in range(0, 601, 62))
    return "#efe5cc", "#5b3f1c", "bottom", grid + out + line("M70 520 Q140 440 200 400 T290 290", "#a6321f", 5, 'stroke-dasharray="3 13"') + line("M280 278 l24 24 M304 278 l-24 24", "#a6321f", 8)


def button():
    return ("#3b1c4a", "#16091f"), "#ffe1a8", "bottom", stars(60, "button") + c(250, 300, 180, "#d9902f") + c(250, 300, 152, "none", 'stroke="#b36f17" stroke-width="10"') + "".join(c(250 + x, 300 + y, 22, "#241030") for x in (-42, 42) for y in (-42, 42)) + line("M208 258 L292 342 M292 258 L208 342", "#ffe1a8", 9) + line("M292 342 Q420 470 470 640", "#ffe1a8", 4)


def letter_o():
    return "#0b5394", "#ffd23f", "none", c(250, 420, 150, "none", 'stroke="#ffd23f" stroke-width="58"') + c(182, 165, 40, "#ffd23f") + c(318, 165, 40, "#ffd23f") + '<clipPath id="k"><circle cx="250" cy="420" r="122"/></clipPath><g clip-path="url(#k)">' + wave(430, 14, 90, "#0a3f73") + "</g>" + p("M205 432 Q250 380 295 432Z", "#6cae75") + r(247, 372, 5, 28, "#5a3a22")


def bread():
    rays = "".join(poly([(250, 430), (250 + 700 * math.cos(a - .06), 430 + 700 * math.sin(a - .06)), (250 + 700 * math.cos(a + .06), 430 + 700 * math.sin(a + .06))], "#ffd98a", 'opacity=".7"') for a in (math.pi + i * math.pi / 11 for i in range(12)))
    return ("#ffb347", "#ffe3b3"), "#5c2d0c", "bottom", rays + p("M90 440 Q80 270 250 265 Q420 270 410 440Z", "#c26a2e") + "".join(line("M{} 320 q22 26 0 70".format(x), "#f3c98b", 12) for x in (170, 240, 310)) + r(0, 440, W, 320, "#fff2dc")


def folded():
    cols, out = ["#ffadad", "#ffd6a5", "#fdffb6", "#caffbf", "#9bf6ff", "#bdb2ff"], ""
    for y in range(4):
        for x in range(5):
            up = 16 if x % 2 else 0
            out += poly([(50 + x * 80, 90 + y * 115 + up), (130 + x * 80, 90 + y * 115 + 16 - up), (130 + x * 80, 205 + y * 115 + 16 - up), (50 + x * 80, 205 + y * 115 + up)], cols[(x + y * 2) % 6], 'stroke="#fff" stroke-width="2"') + (poly([(50 + x * 80, 90 + y * 115 + up), (130 + x * 80, 90 + y * 115 + 16 - up), (130 + x * 80, 205 + y * 115 + 16 - up), (50 + x * 80, 205 + y * 115 + up)], "#000", 'opacity=".06"') if x % 2 else "")
    return "#fbf7f0", "#38405f", "bottom", out + line("M90 500 Q140 380 210 420 T330 260 T420 130", "#e63946", 6, 'stroke-dasharray="2 14"') + c(420, 128, 13, "#e63946") + c(90, 502, 9, "#38405f")


def tidewater():
    lamp = line("M330 330 L372 220 L300 150", "#f6bd60", 9) + p("M206 216 L286 118 L330 196 Z", "#f6bd60") + poly([(206, 216), (330, 196), (330, 330), (110, 330)], "#fff3c4", 'opacity=".35"')
    drawers = r(90, 330, 320, 34, "#774936") + "".join(r(110, 374 + i * 62, 280, 52, "#8a5a44") + r(228, 394 + i * 62, 44, 10, "#f6bd60") for i in range(3))
    return ("#26547c", "#0e2439"), "#fdf6e3", "bottom", lamp + drawers + wave(450, 20, 140, "#3d8eb9") + wave(490, 20, 160, "#2c6f97", 50) + wave(530, 20, 150, "#1c4f70", 20)


def kettle():
    steam = "".join(line("M{} 170 q-22 -32 0 -62 t0 -62".format(x), "#fff", 10, 'opacity=".75"') for x in (215, 250, 285))
    return "#ef7b45", "#fff4e6", "bottom", steam + p("M130 470 Q110 250 250 240 Q390 250 370 470Z", "#1b4965") + r(118, 466, 264, 20, "#0f2f43", 'rx="10"') + p("M140 330 L70 290 L84 270 L160 300Z", "#1b4965") + line("M170 250 Q180 160 250 160 Q320 160 330 250", "#0f2f43", 16) + c(250, 236, 14, "#f4d35e") + p("M160 400 Q170 300 230 280", "none", 'stroke="#5fa8d3" stroke-width="10" stroke-linecap="round" opacity=".7"')


def late():
    folds = "".join(r(x, 0, 18, 600, "#8d0b1f" if i % 2 else "#b3122c") for i, x in enumerate(list(range(0, 140, 18)) + list(range(360, 500, 18))))
    mic = c(250, 300, 34, "#d9dde2") + "".join(line("M{} 285 h{}".format(222 + i, 56 - 2 * i), "#9aa3ad", 2, 'transform="translate(0 {})"'.format(i * 5)) for i in range(5)) + r(242, 334, 16, 210, "#3a3f47") + '<ellipse cx="250" cy="546" rx="60" ry="10" fill="#3a3f47"/>'
    return "#1a0a12", "#ffe8b0", "bottom", poly([(190, -10), (310, -10), (420, 560), (80, 560)], "#fff2c9", 'opacity=".22"') + '<ellipse cx="250" cy="556" rx="170" ry="26" fill="#fff2c9" opacity=".3"/>' + folds + mic


def comets():
    plane = lambda x, y, s, a, col: '<g transform="translate({} {}) rotate({}) scale({})">'.format(x, y, a, s) + poly([(-320, -2), (0, -12), (0, 12), (-320, 6)], "url(#t)", 'opacity=".85"') + poly([(-40, -34), (62, 0), (-40, 8)], col) + poly([(-40, 8), (62, 0), (-26, 34)], "#cfd8ff") + "</g>"
    return ("#ff9ecb", "#3a2c78"), "#ffffff", "bottom", fade("t", "#ffffff00", "#fff", 'x1="0" y1="0" x2="1" y2="0"') + stars(80, "comets", 200, 600) + c(390, 130, 62, "#fff3f8") + plane(330, 260, 1.15, -28, "#ffffff") + plane(200, 380, .8, -22, "#ffe3ef") + plane(400, 470, .6, -30, "#ffe3ef") + p("M0 600 L70 540 L120 580 L210 520 L300 590 L380 545 L500 600 V750 H0Z", "#241a52")


def parish(colours, ground, ink, lead):
    luck, out = random.Random(ground), ""
    for ring in range(6):
        for i in range(12):
            a, b, k0, k1 = i * math.pi / 6, (i + 1) * math.pi / 6, ring * 34, ring * 34 + 34
            out += poly([(250 + k0 * math.cos(a), 270 + k0 * math.sin(a)), (250 + k1 * math.cos(a), 270 + k1 * math.sin(a)), (250 + k1 * math.cos(b), 270 + k1 * math.sin(b)), (250 + k0 * math.cos(b), 270 + k0 * math.sin(b))], luck.choice(colours), 'stroke="{}" stroke-width="5"'.format(lead))
    return ground, ink, "bottom", out


def parish_old():
    luck, out = random.Random("arch"), ""
    out = "".join(r(110 + x * 47, 90 + y * 47, 47, 47, luck.choice(["#8fb8a8", "#6d9a8b", "#c9b27c", "#7c8fa6", "#a9c4c9", "#5c7a86"]), 'stroke="#20282c" stroke-width="5"') for y in range(10) for x in range(6))
    return "#2c363b", "#dfe5dc", "bottom", '<clipPath id="a"><path d="M110 560 V240 Q110 90 250 80 Q390 90 390 240 V560Z"/></clipPath><g clip-path="url(#a)">' + out + "</g>" + line("M110 560 V240 Q110 90 250 80 Q390 90 390 240 V560Z", "#dfe5dc", 9)


def garden():
    spade = r(243, 90, 14, 260, "#8b5e34") + line("M215 90 H285", "#8b5e34", 15) + p("M200 340 H300 V430 Q300 500 250 520 Q200 500 200 430Z", "#c7d0d4")
    sprouts = "".join(line("M{0} 470 q0 -30 0 -44".format(x), "#4c956c", 6) + '<ellipse cx="{}" cy="420" rx="15" ry="7" fill="#4c956c" transform="rotate(-26 {} 420)"/><ellipse cx="{}" cy="420" rx="15" ry="7" fill="#70b77e" transform="rotate(26 {} 420)"/>'.format(x - 11, x - 11, x + 11, x + 11) for x in (60, 125, 375, 440))
    return "#dfe8dc", "#f3ead8", "bottom", spade + sprouts + p("M0 470 Q120 450 250 470 T500 465 V750 H0Z", "#4a2c1a") + p("M200 465 H300 L292 490 H208Z", "#5e3a24") + "".join(c(x, y, k, "#6e4a30") for x, y, k in ((70, 520, 8), (420, 540, 11), (330, 515, 6), (150, 560, 7)))


def junction():
    ties = "".join(poly([(250 - s, y), (250 + s, y), (250 + s * 1.05, y + h), (250 - s * 1.05, y + h)], "#5a4632") for s, y, h in ((16, 336, 3), (26, 350, 4), (40, 370, 6), (60, 398, 8), (86, 436, 11), (122, 486, 15), (168, 550, 20)))
    return ("#f08a24", "#5a1f1a"), "#ffe9cf", "bottom", c(250, 300, 105, "#ffd07a") + p("M0 330 H60 V290 H110 V330 H390 V270 H400 V240 H430 V330 H500 V750 H0Z", "#1c1210") + ties + line("M246 330 L90 620 M254 330 L410 620", "#c9b8a4", 7)


def doors():
    cols = ["#577590", "#577590", "#577590"]
    out = "".join(r(24 + (i % 4) * 116, 70 + (i // 4) * 166, 104, 150, "#c8553d" if i == 10 else ["#4d6a83", "#577590", "#64839f"][i % 3], 'rx="4"') + r(36 + (i % 4) * 116, 84 + (i // 4) * 166, 80, 50, "#000", 'opacity=".12"') + c(114 + (i % 4) * 116, 152 + (i // 4) * 166, 5, "#f2cc8f") for i in range(11))
    return "#1f2a36", "#f2e9dc", "bottom", out + r(24 + 3 * 116, 70 + 2 * 166, 104, 150, "none", 'rx="4" stroke="#3b4a5a" stroke-width="3" stroke-dasharray="6 8"')


def moth():
    wing = lambda s: '<g transform="translate(250 320) scale({} 1)">'.format(s) + p("M6 -20 Q70 -150 200 -140 Q210 -30 90 20 Q40 30 6 10Z", "#b08968") + p("M6 10 Q90 20 140 100 Q90 170 40 120 Q14 80 6 40Z", "#7f5539") + c(130, -80, 22, "#ede0d4") + c(130, -80, 10, "#1b1a2e") + c(74, 78, 13, "#ede0d4") + p("M30 -20 Q90 -90 180 -118", "none", 'stroke="#ddb892" stroke-width="4"') + "</g>"
    return "#1b1a2e", "#fff1c9", "bottom", c(250, 290, 215, "#ffe28a", 'opacity=".18"') + c(250, 290, 160, "#ffe28a", 'opacity=".3"') + c(250, 290, 105, "#ffe9a8") + wing(1) + wing(-1) + '<ellipse cx="250" cy="340" rx="14" ry="72" fill="#5a3d28"/>' + line("M244 272 Q226 220 196 206 M256 272 Q274 220 304 206", "#5a3d28", 5)


def bees():
    out = ""
    for y in range(6):
        for x in range(-1, 6):
            cx, cy = 40 + x * 104 + (y % 2) * 52, 80 + y * 90
            out += poly([(cx + 56 * math.cos(math.pi / 6 + k * math.pi / 3), cy + 56 * math.sin(math.pi / 6 + k * math.pi / 3)) for k in range(6)], ["#ffb703", "#fb8500", "#ffd166", "#ffc43d"][(x * 2 + y) % 4])
    sign = p("M250 170 Q290 190 340 178 Q352 250 330 310 Q300 370 250 392 Q200 370 170 310 Q148 250 160 178 Q210 190 250 170Z", "#fff", 'stroke="#1d1d1b" stroke-width="9"') + '<text x="250" y="342" font-size="170" text-anchor="middle" fill="#1d1d1b">9</text>'
    return "#ffe8b6", "#1d1d1b", "bottom", out + sign


def quills():
    q = "".join(line("M250 400 L{:.1f} {:.1f}".format(250 + (205 + (i % 3) * 18) * math.cos(a), 400 + (205 + (i % 3) * 18) * math.sin(a)), ["#5e548e", "#9f86c0", "#231942"][i % 3], 9) for i, a in enumerate(math.pi * (1.02 + k * .96 / 34) for k in range(35)))
    return "#c8f0dc", "#231942", "bottom", q + p("M110 440 Q120 300 250 300 Q390 300 400 440 Q330 500 250 500 Q160 500 110 440Z", "#e0b1cb") + c(176, 408, 11, "#231942") + c(172, 404, 4, "#fff") + c(110, 434, 13, "#231942") + p("M150 450 Q176 466 200 448", "none", 'stroke="#231942" stroke-width="5" stroke-linecap="round"') + r(180, 488, 24, 26, "#b185a7", 'rx="8"') + r(300, 488, 24, 26, "#b185a7", 'rx="8"')


def clockhouse():
    ticks = "".join(line("M{:.1f} {:.1f} L{:.1f} {:.1f}".format(250 + 84 * math.cos(a), 320 + 84 * math.sin(a), 250 + 98 * math.cos(a), 320 + 98 * math.sin(a)), "#7a2e1d", 6) for a in (k * math.pi / 6 for k in range(12)))
    return ("#f7d9a8", "#e8996b"), "#4a1a10", "bottom", poly([(80, 230), (250, 90), (420, 230)], "#7a2e1d") + r(110, 230, 280, 340, "#fbeedb") + c(250, 320, 108, "#7a2e1d") + c(250, 320, 98, "#fffaf0") + ticks + line("M250 320 L250 252 M250 320 L300 350", "#4a1a10", 9) + c(250, 320, 8, "#4a1a10") + r(222, 470, 56, 100, "#7a2e1d", 'rx="28"') + r(138, 470, 44, 54, "#e8996b") + r(318, 470, 44, 54, "#e8996b") + r(0, 568, W, 190, "#f3c795")


def janitors():
    ring = '<ellipse cx="250" cy="310" rx="215" ry="62" fill="none" stroke="#8ecae6" stroke-width="10" transform="rotate(-18 250 310)" {}/>'
    mop = '<g transform="translate(392 196) rotate(34)">' + r(-6, -120, 12, 170, "#e9c46a", 'rx="6"') + "".join(line("M0 48 q{} 30 {} 62".format(k * 5, k * 9), "#fff", 9) for k in range(-3, 4)) + r(-22, 40, 44, 16, "#e63946", 'rx="6"') + "</g>"
    return "#0b132b", "#e0fbfc", "bottom", stars(150, "orbit") + ring.format("") + c(250, 310, 118, "#f4845f") + p("M136 280 Q250 320 364 276 M133 318 Q250 362 367 312 M146 366 Q250 398 352 366", "none", 'stroke="#d4613f" stroke-width="12"') + '<clipPath id="f"><rect x="0" y="312" width="500" height="200" transform="rotate(-18 250 310)"/></clipPath>' + ring.format('clip-path="url(#f)"') + mop


DRAWINGS = {
    "lighthouse-accountant": lighthouse, "nine-quiet-engines": engines, "marrow-and-tin": marrow, "ice-factory": ice, "last-chimney-sweep": sweep, "whale-post-office": whale, "two-moons": moons,
    "week-without-thursdays": thursdays, "harbour-nine-2017": containers, "harbour-nine-2025": nine, "unlikely-orchard": orchard, "1987-kilometres": kilometres, "grandmother-moon": grandmother,
    "slow-thunder": lambda: thunder("#ffd23f", "#1b1b1e", False), "slow-thunder-2": lambda: thunder("#1b1b1e", "#ff3d81", True), "copperwing": copper, "dr-ampersand": ampersand, "what-the-kelp-knew": kelp,
    "up-down-strange": lifts, "cartographers-apology": island, "button-museum": button, "o": letter_o, "tomorrows-bread": bread, "fold-a-map": folded, "tidewater-office": tidewater, "kettle-and-co": kettle,
    "late-with-odalys": late, "paper-comets": comets, "glass-parish-2008": parish_old,
    "glass-parish-2021": lambda: parish(["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#f78c6b", "#83d0cb", "#9b5de5"], "#101319", "#fff7e8", "#101319"),
    "halvorsens-hage": garden, "sable-junction": junction, "eleven-doors-down": doors, "moth-department": moth, "beekeepers-route-9": bees, "quillfeather": quills, "casa-del-reloj": clockhouse, "orbital-janitors": janitors,
}


DRAWINGS.update(HOUSEHOLD)


def html(title, font):
    ground, ink, where, art = DRAWINGS[title.key]()
    back = "<defs>{}</defs>".format(fade("g", *ground)) + r(0, 0, W, H, "url(#g)") if isinstance(ground, tuple) else r(0, 0, W, H, ground)
    names = title.cast[:3]
    size = 58 if len(title.title) < 13 else 50 if len(title.title) < 22 else 43
    place = {"bottom": "bottom:26px", "top": "top:34px", "none": "bottom:22px"}[where]
    text = '<h1 style="font-size:{}px">{}</h1>'.format(size, title.title.replace("&", "&amp;")) if where != "none" else ""
    return """<!doctype html><meta charset="utf-8"><style>@font-face{{font-family:I;src:url(data:font/ttf;base64,{font})}}
*{{margin:0;font-family:I,sans-serif}} body{{width:500px;height:750px;position:relative;overflow:hidden}} svg{{position:absolute;inset:0;font-family:I}}
div{{position:absolute;left:32px;right:32px;{place};color:{ink}}} h1{{line-height:1.0;letter-spacing:-.025em;text-wrap:balance}}
p{{font-size:13px;letter-spacing:.04em;margin-top:13px;opacity:.82}}</style>
<svg viewBox="0 0 500 750" width="500" height="750">{back}{art}</svg><div>{text}<p>{names}</p></div>""".format(font=font, place=place, ink=ink, back=back, art=art, text=text, names=" &nbsp;·&nbsp; ".join(names))


def main():
    if "--font" not in sys.argv:
        sys.exit(__doc__)
    i = sys.argv.index("--font")
    font = base64.b64encode(open(sys.argv[i + 1], "rb").read()).decode()
    only = sys.argv[1:i] + sys.argv[i + 2:]
    titles = [t for t in Catalogue(1_798_000_000).titles if t.key not in WITHOUT and (not only or t.key in only)]
    with tempfile.TemporaryDirectory(prefix="arrtery-posters-") as folder:
        page = pathlib.Path(folder, "page.html")
        for t in titles:
            page.write_text(html(t, font), encoding="utf-8")
            subprocess.run([str(fetch.chrome()), "--no-sandbox", "--hide-scrollbars", "--force-color-profile=srgb", "--user-data-dir=" + folder + "/profile", "--virtual-time-budget=2000",
                            "--window-size={},{}".format(W, H), "--screenshot=" + str(HERE / (t.key + ".jpg")), page.as_uri()], check=True, stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
    print("drew {} posters, {} KB".format(len(titles), sum(os.path.getsize(HERE / (t.key + ".jpg")) for t in titles) // 1024))


if __name__ == "__main__":
    main()
