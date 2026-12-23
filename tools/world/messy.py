"""A library as people really have one: twenty years, several programs, two computers and a brother-in-law.

About 60 films and 12 shows, all of them invented. `lay` makes it and says of every video what it is, so that a test can
compare. Nothing in here is a trick: every way of naming things below is one that people use.
"""
import os
import unicodedata

from . import video

# How a film can lie there. {t} its name, {y} its year, {d} the name with dots, {i} its number at TMDB, {o} its name at home.
NEAT = "{t} ({y})/{t} ({y}) 1080p.mkv"
FILMS = [
    # Somebody was tidy once.
    (NEAT, "lighthouse-accountant whale-post-office two-moons slow-thunder unlikely-orchard up-down-strange weight-of-postcards ferry-sleeps small-regrets night-bus-vermilion seven-umbrellas"),
    # As they were downloaded.
    ("{d}.{y}.1080p.BluRay.x264-LANTRN/{d}.{y}.1080p.BluRay.x264-LANTRN.mkv", "nine-quiet-engines gravelmouth quarter-past-never"),
    ("{d}.{y}.1080p.WEB-DL.DDP5.1.H.264-HARBR/{d}.{y}.1080p.WEB-DL.DDP5.1.H.264-HARBR.mkv", "polite-invasion small-hours copperwing"),
    ("{d}.{y}.720p.WEB-DL.x264-KITE/9f27ab61c4d8.mkv", "slowest-getaway"),
    # Never put into a folder.
    ("{d}.{y}.720p.BluRay.x264-CRUMB.mkv", "arlo-penn cartwheel-season fold-a-map"),
    ("{t} ({y}).mp4", "who-moved-the-horizon moonlight-plumbing dr-ampersand"),
    ("{t} [{y}] [1080p].mkv", "parallel-parking"),
    # From before there were good names, in a folder of its own.
    ("Old/{t} - {y}.avi", "dust-never-lands thirteen-chairs lantern-smugglers"),
    ("Old/{t} ({y})/CD1/film.avi", "pemberly-sky"),
    ("Old/{t} ({y})/CD2/film.avi", "pemberly-sky"),
    # A media server's idea of neat.
    ("{t} ({y}) {{tmdb-{i}}}/{t} ({y}) {{tmdb-{i}}} [Bluray-1080p].mkv", "cartographers-apology harbour-nine-2025 underwater-piano"),
    ("{t} ({y}) [tmdbid-{i}]/{t} ({y}) - 2160p.mkv", "good-evening-machine"),
    # The children's, the ones in 4K, and those somebody sorted by country.
    ("Kids/{t} ({y})/{t}.mkv", "reluctant-volcano cinnamon-detective"),
    ("4K/{t} ({y})/{d}.{y}.2160p.UHD.BluRay.HEVC-LANTRN.mkv", "week-without-thursdays 1987-kilometres"),
    ("Documentaries/{t} ({y}).mkv", "what-the-kelp-knew antarctica-continued"),
    ("Foreign/{o} ({y})/{o}.mkv", "ice-factory last-chimney-sweep red-ferryman madame-vire paper-lighthouse brennau"),
    # Those that belong together.
    ("Second Best Detective Collection/{t} ({y})/{t} ({y}).mkv", "second-best-detective second-best-detective-2"),
    # "The" at the end, so that it sorts well.
    ("{x} ({y})/{x} ({y}) 1080p.mkv", "cloud-inspector marmalade-offensive tram-5"),
    # A year that is off by one, and one that begins with a year.
    ("{t} ({b})/{t} ({b}).mkv", "eleven-percent-rain"),
    ("{t} ({y})/{t} ({y}) 1080p.mkv", "2041-long-weekend salt-winter-king button-museum"),
    ("{d}.{y}.1080p.WEB.H264-MOSSY/{d}.{y}.1080p.WEB.H264-MOSSY.mkv", "slow-thunder-2"),
    # The same film twice: a small one for the train.
    ("{t} ({y})/{t} ({y}) 480p travel.mp4", "small-regrets"),
]

# What only the owner knows: a name two films have, and things that are nobody's business.
UNCLEAR = [("Harbour Nine/Harbour Nine.mkv", "harbour-nine-2017"), ("Holiday 2019/beach day.mp4", None), ("Holiday 2019/the boat.mp4", None), ("Holiday 2019/uncle falls in.mp4", None), ("untitled folder/final_v3_really.mp4", None)]

# {n} the name, {s} and {e} season and episode, {a} counted from the first one ever, {q} what the episode is called, {day} its date.
SHOWS = [
    ("kettle-and-co", "{n} (2009)/Season {s:02d}/{n} - S{s:02d}E{e:02d} - {q}.mkv", None),
    ("sable-junction", "Sable Junction/Season {s}/Sable.Junction.S{s:02d}E{e:02d}.1080p.WEB-DL.DDP5.1.H.264-HARBR.mkv", lambda s, e: s < 3),
    ("sable-junction", "Sable.Junction.S03.720p.HDTV.x264-KITE/Sable.Junction.S03E{e:02d}.720p.HDTV.x264-KITE.mkv", lambda s, e: s == 3),
    ("eleven-doors-down", "Eleven Doors Down/{e} - {q}.mkv", None),
    ("paper-comets", "Anime/[Tansu] Paper Comets/[Tansu] Paper Comets - {a:02d} [1080p].mkv", None),
    ("glass-parish-2021", "The Glass Parish (2021)/S{s:02d}/The Glass Parish {s}x{e:02d}.mkv", None),
    ("glass-parish-2008", "The Glass Parish UK/Series {s}/The.Glass.Parish.2008.S{s:02d}E{e:02d}.mkv", None),
    ("tidewater-office", "The Tidewater Office/The.Tidewater.Office.S{s:02d}E{e:02d}.1080p.WEB-DL.H.264-HARBR/The.Tidewater.Office.S{s:02d}E{e:02d}.1080p.WEB-DL.H.264-HARBR.mkv", lambda s, e: s != 2 or e < 7),
    ("beekeepers-route-9", "Beekeepers of Route 9/Season 1/Episode {e}.mkv", None),
    ("casa-del-reloj", "The Clock House [tvdbid-{v}]/Season {s}/The Clock House S{s:02d}E{e:02d}.mkv", None),
    ("late-with-odalys", "Late with Odalys Finch/Late.with.Odalys.Finch.{day}.720p.HDTV.x264-CRUMB.mkv", None),
    ("halvorsens-hage", "Halvorsens hage (2023)/Halvorsens.hage.S{s:02d}E{e:02d}.NORWEGIAN.1080p.WEB.H264-KITE.mkv", None),
    ("orbital-janitors", "Orbital Janitors/Season 1/Orbital Janitors - S01E{e:02d} - {q}.mkv", None),
]
# An evening's work that nobody can read any more.
LEFT_OVER = [("Kettle & Co. (2009)/Season 02/the one with the tea cosy.mkv", None)]

# What else lies around. None of it is a film.
CRUMBS = {
    "Nine.Quiet.Engines.2019.1080p.BluRay.x264-LANTRN/Sample/sample-nine.quiet.engines.mkv": 900, "Nine.Quiet.Engines.2019.1080p.BluRay.x264-LANTRN/lantrn-nqe.nfo": 200,
    "The Lighthouse Accountant (2021)/Extras/How the lamp was lit.mkv": 9000, "The Lighthouse Accountant (2021)/The Lighthouse Accountant (2021) 1080p.en.srt": 800, "The Lighthouse Accountant (2021)/The Lighthouse Accountant (2021) 1080p.nl.srt": 800,
    "Slow Thunder (2013)/Slow Thunder (2013)-trailer.mp4": 9000, "The Whale Post Office (2020)/poster.jpg": 900, "The Whale Post Office (2020)/The Whale Post Office (2020) 1080p.en.srt": 800, "Thumbs.db": 50, "Kids/.DS_Store": 50, "Old/list of films.txt": 400,
}


def words(t):
    """The names of one film, as somebody would spell them for a disk."""
    clean = lambda n: "".join(ch for ch in n if ch not in '\\/:*?"<>|')
    name = clean(t.title)
    dots = name.replace("&", "and").replace("'", "").replace(",", "").replace(".", "").replace(" ", ".")
    last = "{}, The".format(name[4:]) if name.startswith("The ") else name
    # A Mac writes an ø or an é in two pieces.
    return dict(t=name, y=t.year, b=t.year - 1, d=dots, x=last, i=t.tmdb_id, o=unicodedata.normalize("NFD", clean(t.original)))


def lay(world, films, tv):
    """Makes all of it. Answers {path: what it is}, None for what nobody but its owner can say."""
    c, made = world.catalogue, {}

    def put(folder, path, unit, minutes=95, height=1080, size=60_000):
        path = os.path.join(folder, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(video.matroska("messy" + path[len(folder):], minutes, height, size=size))
        made[path] = unit and unit.key

    for how, keys in FILMS:
        for t in map(c.title, keys.split()):
            path = how.format(**words(t))
            put(films, path, t.units[0], t.minutes / (2 if "CD" in how else 1), 2160 if "2160p" in path else 720 if "720p" in path else 480 if "480p" in path or path.endswith(".avi") else 1080)
    for path, key in UNCLEAR:
        put(films, path, key and c.unit(key))
    for key, how, which in SHOWS:
        t = c.title(key)
        name = "".join(ch for ch in t.title if ch not in '\\/:*?"<>|')
        for u in t.units:
            if u.special or not u.airs or u.airs > world.now() or which and not which(u.season, u.episode):
                continue
            put(tv, how.format(n=name, s=u.season, e=u.episode, a=u.absolute or 0, q=u.name, day=u.day.replace("-", "."), v=t.tvdb_id), u, u.minutes, 720 if "720p" in how else 1080)
    for path, _ in LEFT_OVER:
        put(tv, path, None)
    for path, size in CRUMBS.items():
        os.makedirs(os.path.dirname(os.path.join(films, path)), exist_ok=True)
        with open(os.path.join(films, path), "wb") as f:
            f.write(b"." * size)
    return made
