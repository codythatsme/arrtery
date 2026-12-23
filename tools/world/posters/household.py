"""The posters of what a household has collected over the years. They are simpler than the ones in make.py, one idea each."""
import math
import random

W, H = 500, 750


def c(x, y, r, fill, more=""):
    return '<circle cx="{:.1f}" cy="{:.1f}" r="{:.1f}" fill="{}" {}/>'.format(x, y, r, fill, more)


def r(x, y, w, h, fill, more=""):
    return '<rect x="{:.1f}" y="{:.1f}" width="{:.1f}" height="{:.1f}" fill="{}" {}/>'.format(x, y, w, h, fill, more)


def p(d, fill="none", more=""):
    return '<path d="{}" fill="{}" {}/>'.format(d, fill, more)


def line(d, colour, width, more=""):
    return p(d, "none", 'stroke="{}" stroke-width="{}" stroke-linecap="round" stroke-linejoin="round" {}'.format(colour, width, more))


def at(x, y, inner, turn=0, size=1):
    return '<g transform="translate({:.1f} {:.1f}) rotate({}) scale({})">{}</g>'.format(x, y, turn, size, inner)


def ring(x, y, radius, colour, width, more=""):
    return c(x, y, radius, "none", 'stroke="{}" stroke-width="{}" {}'.format(colour, width, more))


def umbrella(colour, stick="#2b2d42"):
    return line("M0 -78 V66 Q0 88 20 88 Q36 88 36 70", stick, 6) + p("M-80 0 Q-74 -76 0 -76 Q74 -76 80 0 Q60 -16 40 0 Q20 -16 0 0 Q-20 -16 -40 0 Q-60 -16 -80 0Z", colour)


def cloud(colour, more=""):
    return "<g {}>".format(more) + c(-60, 0, 38, colour) + c(-10, -26, 54, colour) + c(52, -4, 42, colour) + r(-96, -4, 190, 42, colour, 'rx="21"') + "</g>"


def hills(*rows):
    return "".join(p("M0 {0} Q120 {1} 250 {0} T500 {0} V750 H0Z".format(y, y - high), colour) for y, high, colour in rows)


def hat(colour, band):
    return r(-46, -90, 92, 90, colour, 'rx="8"') + r(-46, -28, 92, 18, band) + r(-78, -6, 156, 14, colour, 'rx="7"')


def clock(x, y, size, face, ink, hour, minute):
    hand = lambda turn, long, wide: line("M{} {} L{:.1f} {:.1f}".format(x, y, x + long * math.sin(turn * 2 * math.pi), y - long * math.cos(turn * 2 * math.pi)), ink, wide)
    return c(x, y, size, ink) + c(x, y, size * .88, face) + hand(hour / 12, size * .45, size * .1) + hand(minute / 60, size * .68, size * .07) + c(x, y, size * .08, ink)


def chair(colour):
    return line("M-18 -60 V40 M18 -4 V40 M-18 -4 H18", colour, 8) + r(-22, -62, 8, 40, colour, 'rx="4"')


def gear(x, y, size, colour, hole):
    teeth = "".join(at(x, y, r(-size * .13, -size * 1.18, size * .26, size * .3, colour), k * 36) for k in range(10))
    return teeth + c(x, y, size, colour) + c(x, y, size * .42, hole)


def boat(hull, sail):
    return p("M-120 0 H120 L88 52 H-88Z", hull) + r(-60, -48, 96, 48, sail) + r(8, -92, 18, 46, hull)


def many(n, seed, draw):
    luck = random.Random(seed)
    return "".join(draw(i, luck) for i in range(n))


def night(n, seed, low=460):
    return many(n, seed, lambda i, k: c(k.uniform(0, W), k.uniform(0, low), k.choice([1, 1.5, 2.2]), "#fff", 'opacity="{:.2f}"'.format(k.uniform(.3, .9))))


def bridge():
    left = "".join(line("M{0} 380 Q{1} 290 {2} 380".format(x, x + 45, x + 90), "#5b3a29", 10) for x in (-60, 40))
    return left + r(0, 366, 170, 16, "#5b3a29") + r(330, 366, 170, 16, "#5b3a29") + line("M170 374 H330", "#5b3a29", 4, 'stroke-dasharray="4 14"') + r(120, 366, 16, 190, "#5b3a29") + r(360, 366, 16, 190, "#5b3a29") + hills((520, 30, "#7fa99b"), (560, 20, "#547c70"))


def bus():
    windows = "".join(r(92 + i * 56, 300, 42, 46, "#ffd166" if i != 3 else "#26203a", 'rx="6"') for i in range(6))
    return night(80, "bus", 300) + r(70, 270, 360, 150, "#e63946", 'rx="22"') + windows + r(70, 372, 360, 10, "#b32231") + c(150, 424, 30, "#0d0b16") + c(350, 424, 30, "#0d0b16") + c(150, 424, 12, "#8d99ae") + c(350, 424, 12, "#8d99ae") + r(0, 452, W, 6, "#5c4d7d") + p("M430 350 L540 310 V430 L430 392Z", "#ffd166", 'opacity=".35"')


def rain():
    drops = many(70, "rain", lambda i, k: line("M{0:.0f} {1:.0f} l-8 26".format(k.uniform(0, 520), k.uniform(170, 560)), "#ffffff", 3, 'opacity=".5"'))
    return drops + at(250, 180, cloud("#ffffff"), 0, 1.3) + line("M120 250 L380 520", "#1d3557", 26) + c(150, 440, 46, "none", 'stroke="#1d3557" stroke-width="22"') + c(350, 330, 46, "none", 'stroke="#1d3557" stroke-width="22"')


def crack():
    return at(120, 170, cloud("#fff", 'opacity=".9"')) + at(400, 280, cloud("#fff", 'opacity=".7"'), 0, .8) + line("M330 0 L300 90 L340 130 L290 210 L322 260", "#14213d", 7) + line("M214 600 L282 226 M262 600 L322 236", "#8d5a2b", 9) + "".join(line("M{:.0f} {:.0f} L{:.0f} {:.0f}".format(219 + i * 7.6, 570 - i * 42, 264 + i * 7, 570 - i * 42), "#8d5a2b", 7) for i in range(8)) + c(292, 262, 17, "#e0a37e") + r(272, 280, 40, 66, "#d62828", 'rx="14"')


def cinnamon():
    swirl = "M250 250 " + " ".join("L{:.1f} {:.1f}".format(250 + (6 + a * 3.55) * math.cos(a), 250 + (6 + a * 3.55) * math.sin(a)) for a in (k / 6 for k in range(0, 210)))
    return c(250, 250, 158, "#c98a4b") + line(swirl, "#7b4a21", 13) + ring(250, 250, 172, "#3d2314", 20) + line("M372 372 L456 470", "#3d2314", 38)


def postcards():
    colours = ["#e76f51", "#2a9d8f", "#e9c46a", "#457b9d"]
    return many(12, "post", lambda i, k: at(250 + k.uniform(-60, 60), 500 - i * 34, r(-105, -34, 210, 68, colours[i % 4], 'rx="4"') + r(64, -24, 28, 34, "#fff7e6") + line("M-84 -10 H20 M-84 6 H0", "#fff7e6", 4), round(k.uniform(-9, 9))))


def horizon():
    return c(250, 290, 120, "#ff9f1c") + '<g transform="rotate(-9 250 330)">' + r(-60, 330, 640, 460, "#2ec4b6") + "".join(line("M{} {} h{}".format(60 + i * 37 % 300, 360 + i * 22, 60 + i * 11), "#ffffff", 4, 'opacity=".4"') for i in range(8)) + "</g>" + line("M390 560 L410 330 L430 560 M410 330 v-34", "#22223b", 8) + r(394, 280, 40, 24, "#22223b", 'rx="5"')


def ferryman():
    return r(0, 0, W, 330, "#ffb4a2") + c(250, 330, 92, "#d00000") + r(0, 330, W, 420, "#6d6875") + "".join(r(250 - 92 + i * 13, 344 + i * 20, 184 - i * 26, 7, "#d00000", 'opacity=".55"') for i in range(6)) + at(250, 330, p("M-130 0 Q0 46 130 0 L104 34 H-104Z", "#1b1b2f") + c(-6, -92, 15, "#1b1b2f") + p("M-24 0 L-16 -76 H8 L18 0Z", "#1b1b2f") + line("M12 -58 L74 56", "#1b1b2f", 6))


def papershine():
    return p("M210 520 L226 250 H274 L290 520Z", "#ffffff") + p("M250 250 V520 L290 520 L274 250Z", "#d7dde8") + p("M214 250 L250 200 L286 250Z", "#ef476f") + p("M250 232 L-20 120 V210Z", "#ffe66d", 'opacity=".75"') + p("M250 232 L520 300 V390Z", "#ffe66d", 'opacity=".4"') + "".join(at(70 + i * 120, 556 + (i % 2) * 22, p("M-34 0 H34 L22 20 H-22Z M-2 -2 V-34 L22 -2Z", "#ffffff")) for i in range(4))


def smugglers():
    return night(60, "smug", 260) + c(120, 130, 40, "#f1faee") + at(250, 400, p("M-170 0 H170 Q150 74 90 80 H-90 Q-150 74 -170 0Z", "#0b132b")) + "".join(c(130 + i * 60, 372, 46, "#ffb703", 'opacity=".18"') + r(118 + i * 60, 352, 24, 38, "#ffb703", 'rx="6"') + line("M{0} 352 q12 -22 24 0".format(118 + i * 60), "#fb8500", 4) for i in range(5)) + "".join(line("M{} {} h{}".format(40 + i * 53 % 330, 500 + i * 16, 70), "#5bc0be", 4, 'opacity=".5"') for i in range(6))


def orange():
    leaf = p("M250 150 Q300 90 360 120 Q320 170 250 150Z", "#386641")
    return c(250, 280, 140, "#f77f00") + "".join(line("M250 280 L{:.1f} {:.1f}".format(250 + 112 * math.cos(a), 280 + 112 * math.sin(a)), "#fcbf49", 5) for a in (k * math.pi / 5 for k in range(10))) + ring(250, 280, 120, "#fcbf49", 9) + leaf + "".join(at(90 + i * 64, 520, r(-9, -70, 18, 70, "#6a994e" if i % 2 else "#bc4749", 'rx="9"') + c(0, -84, 14, "#f2cc8f"), -8 if i < 3 else 8) for i in range(6))


def tram():
    return "".join(r(0, 90 + i * 52, W, 4, "#1d3557") for i in range(5)) + "".join(at(x, y, '<ellipse rx="22" ry="16" fill="#1d3557" transform="rotate(-20)"/>' + r(17, -84, 6, 84, "#1d3557")) for x, y in ((70, 300), (150, 248), (430, 196))) + at(290, 250, r(-96, -60, 190, 118, "#ffb703", 'rx="16"') + "".join(r(-80 + i * 54, -42, 42, 40, "#8ecae6", 'rx="5"') for i in range(3)) + r(-96, 14, 190, 10, "#fb8500") + c(-52, 62, 18, "#1d3557") + c(52, 62, 18, "#1d3557") + line("M0 -60 L-26 -94 H30", "#1d3557", 5))


def mountain():
    return c(370, 150, 46, "#fefae0") + p("M-20 560 L210 130 L330 350 L380 280 L540 560Z", "#264653") + p("M210 130 L160 224 L196 206 L216 250 L244 200 L262 226Z", "#fefae0") + hills((560, 34, "#2a9d8f")) + line("M20 600 Q120 520 190 540 T300 440 T330 360", "#e9c46a", 5, 'stroke-dasharray="3 13"') + line("M330 356 v-40", "#e63946", 5) + p("M330 316 l30 10 l-30 12Z", "#e63946")


def piano():
    keys = "".join(r(70 + i * 40, 330, 37, 130, "#ffffff", 'rx="4"') for i in range(9)) + "".join(r(97 + i * 40, 330, 22, 78, "#03045e") for i in (0, 1, 3, 4, 5, 7))
    bubbles = many(16, "piano", lambda i, k: ring(k.uniform(40, 460), k.uniform(40, 300), k.uniform(6, 20), "#caf0f8", 4, 'opacity=".7"'))
    return bubbles + r(50, 290, 400, 44, "#03045e", 'rx="10"') + keys + r(50, 460, 400, 20, "#03045e") + many(9, "weed", lambda i, k: line("M{0:.0f} 620 q-22 -50 0 -90 t0 {1:.0f}".format(20 + i * 58, -k.uniform(30, 90)), "#0b6e4f", 9))


def lift():
    return r(150, 60, 200, 460, "#22223b", 'rx="10"') + r(166, 76, 80, 430, "#f2e9e4") + r(254, 76, 80, 430, "#c9ada7") + r(246, 76, 8, 430, "#ffd166") + "".join(c(400, 180 + i * 40, 12, "#ffd166" if i == 4 else "#4a4e69") for i in range(6)) + p("M206 506 v-150 q0 -20 18 -20 q18 0 18 20 v150Z", "#22223b") + c(224, 312, 20, "#22223b")


def tent():
    stripes = "".join(p("M250 120 L{} 420 H{}Z".format(60 + i * 54, 60 + (i + 1) * 54), "#e63946" if i % 2 else "#f1faee") for i in range(7))
    return stripes + "".join(c(87 + i * 54, 420, 27, "#e63946" if i % 2 else "#f1faee") for i in range(7)) + r(74, 420, 352, 110, "#1d3557") + p("M220 530 Q222 440 250 430 Q278 440 280 530Z", "#ffb703") + line("M250 120 V76", "#1d3557", 6) + p("M250 76 l44 14 l-44 14Z", "#ffb703")


def riders():
    horse = p("M-34 0 L-30 -34 Q0 -48 30 -34 L44 -62 L56 -54 L40 -20 L34 0 H26 L22 -18 H-20 L-26 0Z", "#3d1f0f")
    man = p("M-8 -40 L-6 -74 H10 L12 -40Z", "#3d1f0f") + c(2, -82, 9, "#3d1f0f") + r(-16, -92, 36, 5, "#3d1f0f") + r(-6, -103, 16, 12, "#3d1f0f")
    return c(330, 300, 116, "#fff1c9") + p("M0 430 Q250 408 500 430 V750 H0Z", "#9c3d1b") + "".join(at(80 + i * 112, 430, horse + (man if i < 3 else ""), 0, .95) for i in range(4))


def magnifier(colour, medal):
    eye = p("M150 270 Q250 176 350 270 Q250 364 150 270Z", "#fff") + c(250, 270, 38, colour) + c(250, 270, 16, "#111")
    return ring(250, 270, 140, "#14213d", 26) + eye + line("M350 372 L440 480", "#14213d", 40) + at(110, 450, c(0, 0, 42, medal) + '<text x="0" y="17" font-size="48" text-anchor="middle" fill="#14213d" font-weight="600">2</text>')


def calendar():
    return r(90, 120, 320, 350, "#ffffff", 'rx="20"') + r(90, 120, 320, 74, "#ff006e", 'rx="20"') + r(90, 170, 320, 24, "#ff006e") + "".join(r(112 + (i % 5) * 57, 216 + i // 5 * 60, 46, 46, "#3a0ca3" if i % 5 > 2 or i > 9 else "#e0e1ff", 'rx="8"') for i in range(20)) + "".join(r(160 + i * 160, 98, 16, 50, "#f1f1f1", 'rx="8"') for i in range(2))


def window():
    return night(70, "wire", 460) + r(130, 100, 240, 340, "#ffd6a5", 'rx="120"') + r(150, 120, 200, 320, "#26304f", 'rx="100"') + line("M250 120 V440 M150 280 H350", "#ffd6a5", 10) + line("M250 440 v24 h70 v40 h-120 v50 h60", "#8ecae6", 16) + "".join(c(260, 580 + i * 26, 7 - i, "#8ecae6") for i in range(3))


HOUSEHOLD = {
    "seven-umbrellas": lambda: ("#f1faee", "#1d3557", "bottom", "".join(at(100 + i % 3 * 150, 150 + i // 3 * 170, umbrella(k), (-14, 8, 16, -6, 12, -10, 4)[i], .82) for i, k in enumerate(["#e63946", "#457b9d", "#f4a261", "#2a9d8f", "#e9c46a", "#9b5de5", "#1d3557"]))),
    "reluctant-volcano": lambda: (("#ff9e7a", "#ffd6a5"), "#ffffff", "bottom", p("M60 560 L200 220 Q250 250 300 220 L440 560Z", "#4a1942") + p("M200 220 Q250 250 300 220 L318 264 Q290 250 280 300 Q262 262 240 320 Q226 262 184 262Z", "#ef233c") + at(250, 130, cloud("#fff", 'opacity=".85"'), 0, .9) + line("M206 420 q14 12 28 0 M266 420 q14 12 28 0 M232 470 q18 -14 36 0", "#ffd6a5", 6) + hills((560, 26, "#118ab2"))),
    "salt-winter-king": lambda: ("#dff3fb", "#1b3a57", "bottom", p("M130 340 L110 160 L190 240 L250 120 L310 240 L390 160 L370 340Z", "#7cc6e8") + r(130, 340, 240, 40, "#4a9cc7") + "".join(c(x, y, 13, "#ffffff") for x, y in ((110, 154), (250, 114), (390, 154))) + many(90, "salt", lambda i, k: r(k.uniform(40, 460), k.uniform(60, 600), 6, 6, "#ffffff", 'transform="rotate({} 250 300)"'.format(k.randint(0, 30)))) + p("M60 600 L250 410 L440 600Z", "#ffffff")),
    "parallel-parking": lambda: ("#3a3d44", "#ffffff", "bottom", "".join(r(300, 40 + i * 130, 130, 8, "#fff") for i in range(5)) + "".join(at(364, y, r(-44, -52, 88, 104, k, 'rx="20"') + r(-34, -26, 68, 26, "#1b1d22", 'rx="8"')) for y, k in ((108, "#8d99ae"), (368, "#8d99ae"))) + at(210, 300, r(-44, -56, 88, 112, "#ffd60a", 'rx="20"') + r(-34, -28, 68, 28, "#1b1d22", 'rx="8"'), 34) + line("M120 560 Q130 420 200 340", "#ffd60a", 5, 'stroke-dasharray="6 14"')),
    "polite-invasion": lambda: (("#240046", "#7b2cbf"), "#f8edff", "bottom", night(90, "polite") + p("M170 250 L90 560 H410 L330 250Z", "#e0aaff", 'opacity=".28"') + '<ellipse cx="250" cy="230" rx="170" ry="46" fill="#c0c7d6"/><ellipse cx="250" cy="206" rx="84" ry="54" fill="#9bf6ff"/>' + "".join(c(130 + i * 60, 236, 9, "#ffd166") for i in range(5)) + at(250, 470, r(-60, 40, 120, 14, "#5a189a") + c(0, -36, 26, "#80ed99") + p("M-20 40 Q-24 -12 0 -12 Q24 -12 20 40Z", "#80ed99") + c(-9, -38, 6, "#10002b") + c(9, -38, 6, "#10002b") + at(34, 4, hat("#10002b", "#ff5d8f"), 20, .4))),
    "understudys-understudy": lambda: ("#7d1128", "#ffe5ec", "bottom", "".join(p("M{0} 0 Q{1} 280 {0} 560 H{2} Q{3} 280 {2} 0Z".format(i * 63, i * 63 + 18, i * 63 + 34, i * 63 + 50), "#a4133c") for i in range(8)) + "".join(at(170 + i * 80, 560 - i * 14, c(0, -150, 24, k) + p("M-30 0 Q-32 -118 0 -118 Q32 -118 30 0Z", k), 0, 1 + i * .12) for i, k in enumerate(["#ffb3c1", "#ff758f", "#22000a"]))),
    "night-bus-vermilion": lambda: (("#10002b", "#5a189a"), "#ffe5d9", "bottom", bus()),
    "eleven-percent-rain": lambda: (("#a8dadc", "#457b9d"), "#ffffff", "bottom", rain()),
    "pemberly-sky": lambda: (("#4cc9f0", "#caf0f8"), "#14213d", "bottom", crack()),
    "small-regrets": lambda: ("#ece4db", "#3b2f2f", "bottom", "".join(r(60 + i % 3 * 135, 80 + i // 3 * 150, 110, 120, "#3b2f2f") + r(70 + i % 3 * 135, 90 + i // 3 * 150, 90, 100, k) for i, k in enumerate(["#e07a5f", "#ece4db", "#81b29a", "#f2cc8f", "#3d405b", "#ece4db", "#ece4db", "#e07a5f", "#81b29a"])) + c(115, 140, 20, "#ece4db") + line("M365 260 v60", "#f2cc8f", 6)),
    "gravelmouth": lambda: ("#2f3030", "#ffd9a0", "bottom", many(150, "gravel", lambda i, k: c(250 + k.gauss(0, 105), 190 + abs(k.gauss(0, 170)), k.uniform(9, 30), k.choice(["#57534e", "#78716c", "#44403c", "#8c857d"]))) + p("M150 300 Q250 380 350 300 Q330 440 250 440 Q170 440 150 300Z", "#120f0e")),
    "slowest-getaway": lambda: (("#ffe8a3", "#f7b267"), "#fefae0", "bottom", c(120, 150, 52, "#fff8e1") + at(250, 420, boat("#5e503f", "#c1121f"), 0, 1.15) + "".join(at(190 + i * 46, 400, c(0, -52, 15, "#22333b") + r(-15, -58, 30, 9, "#fff") + p("M-16 0 Q-16 -36 0 -36 Q16 -36 16 0Z", "#22333b")) for i in range(2)) + r(0, 470, W, 300, "#588157") + r(0, 462, W, 16, "#84a98c") + "".join(line("M{} {} h80".format(30 + i * 97 % 380, 500 + i * 15), "#a3b18a", 4) for i in range(6))),
    "ferry-sleeps": lambda: (("#03071e", "#1d3461"), "#e0fbfc", "bottom", night(100, "ferry", 340) + ring(360, 130, 44, "#f1faee", 10) + at(250, 420, boat("#e0fbfc", "#98c1d9"), 0, 1.2) + "".join('<text x="{}" y="{}" font-size="{}" fill="#e0fbfc" opacity="{}">z</text>'.format(290 + i * 30, 280 - i * 40, 34 + i * 12, .9 - i * .2) for i in range(4)) + hills((490, 16, "#14284b"), (530, 14, "#0b1a33"))),
    "cinnamon-detective": lambda: ("#ffe8d6", "#3d2314", "bottom", cinnamon()),
    "arlo-penn": lambda: (("#f4d9b0", "#e9b872"), "#fff4d6", "bottom", c(250, 230, 76, "#fff4d6") + bridge()),
    "moonlight-plumbing": lambda: ("#10182f", "#ffd6a5", "bottom", window()),
    "weight-of-postcards": lambda: ("#f8f1e5", "#264653", "bottom", postcards()),
    "antarctica-continued": lambda: (("#e3f4ff", "#8ecae6"), "#023047", "bottom", c(380, 130, 34, "#ffffff") + p("M40 400 L130 250 L190 310 L270 170 L350 300 L400 260 L470 400Z", "#ffffff") + p("M270 170 L300 290 L350 300Z M130 250 L150 340 L190 310Z", "#bde0fe") + p("M40 400 H470 L380 560 L300 520 L230 600 L150 510Z", "#219ebc", 'opacity=".75"') + r(0, 396, W, 6, "#023047", 'opacity=".5"')),
    "who-moved-the-horizon": lambda: (("#ffe5b4", "#ffbf69"), "#ffffff", "bottom", horizon()),
    "quarter-past-never": lambda: ("#101418", "#e8f1f2", "bottom", clock(250, 270, 170, "#e8f1f2", "#d1495b", 12.25, 15) + r(228, 60, 44, 40, "#d1495b") + "".join(r(60 + i * 100, 540, 60, 8, "#d1495b") for i in range(4))),
    "red-ferryman": lambda: ("#6d6875", "#ffe8e0", "bottom", ferryman()),
    "madame-vire": lambda: ("#ffd9e8", "#5a1846", "bottom", "".join(clock(x, y, s, "#fff7fb", k, h, m) for x, y, s, k, h, m in ((110, 120, 70, "#c9184a", 3, 40), (270, 150, 90, "#5a1846", 9, 5), (420, 100, 56, "#ff758f", 6, 22), (90, 290, 60, "#5a1846", 1, 50), (400, 270, 84, "#c9184a", 11, 12), (200, 370, 100, "#ff758f", 4, 33), (370, 440, 66, "#5a1846", 8, 48), (70, 460, 54, "#c9184a", 2, 18)))),
    "paper-lighthouse": lambda: (("#5e60ce", "#48bfe3"), "#ffffff", "bottom", papershine()),
    "brennau": lambda: ("#22333b", "#f2e8cf", "bottom", gear(180, 220, 104, "#bc6c25", "#22333b") + gear(356, 330, 82, "#dda15e", "#22333b") + gear(170, 460, 66, "#606c38", "#22333b") + "".join(p("M{0} 590 v-{1} l18 -26 l18 26 v{1}Z".format(20 + i * 48, 26 + i * 37 % 60), "#0d1518") for i in range(10))),
    "small-hours": lambda: ("#ffd23f", "#2b2d42", "bottom", at(250, 520, hat("#2b2d42", "#ee4266"), 0, 1.5) + at(258, 392, hat("#3bceac", "#2b2d42"), 5, 1.25) + at(246, 286, hat("#ee4266", "#ffd23f"), -6, 1.05) + at(254, 196, hat("#0ead69", "#fff"), 7, .8) + at(250, 128, hat("#2b2d42", "#ffd23f"), -4, .55)),
    "lantern-smugglers": lambda: (("#1c2541", "#3a506b"), "#ffe8b6", "bottom", smugglers()),
    "marmalade-offensive": lambda: ("#fdf0d5", "#5f0f40", "bottom", orange()),
    "tram-5": lambda: ("#edf6f9", "#1d3557", "bottom", tram()),
    "nobody-told-the-mountain": lambda: (("#f4a261", "#fbe3c5"), "#fefae0", "bottom", mountain()),
    "thirteen-chairs": lambda: ("#d8f3dc", "#1b4332", "bottom", "".join(at(80 + i % 5 * 85, 130 + i // 5 * 150, chair("#e76f51" if i == 12 else "#1b4332"), (i * 47 % 30) - 15 if i > 8 else 0) for i in range(13))),
    "cloud-inspector": lambda: (("#90e0ef", "#ade8f4"), "#03045e", "bottom", at(250, 250, cloud("#ffffff"), 0, 2.0) + at(330, 300, ring(0, 0, 64, "#d00000", 9) + '<text x="0" y="13" font-size="34" text-anchor="middle" fill="#d00000" font-weight="600">VOID</text>', -16) + at(110, 500, cloud("#ffffff", 'opacity=".7"'), 0, .7) + at(420, 90, cloud("#ffffff", 'opacity=".7"'), 0, .5)),
    "underwater-piano": lambda: (("#0077b6", "#023e8a"), "#caf0f8", "bottom", piano()),
    "good-evening-machine": lambda: ("#9a8c98", "#ffffff", "bottom", lift()),
    "cartwheel-season": lambda: (("#a2d2ff", "#bde0fe"), "#1d3557", "bottom", tent() + hills((540, 20, "#80b918"))),
    "dust-never-lands": lambda: (("#ffb347", "#e85d04"), "#fff1c9", "bottom", riders()),
    "second-best-detective": lambda: ("#fca311", "#14213d", "bottom", magnifier("#3a86ff", "#e5e5e5")),
    "second-best-detective-2": lambda: ("#e5383b", "#ffffff", "bottom", magnifier("#38b000", "#e5e5e5")),
    "2041-long-weekend": lambda: (("#3a0ca3", "#f72585"), "#ffffff", "bottom", calendar()),
}
