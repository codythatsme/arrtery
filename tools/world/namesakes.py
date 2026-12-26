"""Titles that the lists know and nobody here has: namesakes, short films, and names that are hard to look up.

Nobody posts them, and `/world/titles` does not list them, but `/world/titles/<key>` does. A test puts files for them into a
folder with `files`: `./dev world files folder=… title=attic-fernside as="The Attic/Season {s:02d}/The Attic - S{s:02d}E{e:02d} - {q}.mkv"`.
"""

# As in catalogue.py. `known`: how many people know a film, as TMDB counts votes. `abroad`: a name that only TMDB has. `numbered`: the list knows no names of its episodes.
FILMS = [
    # Two with one name from one year: one that everybody has seen, and somebody's nine minutes.
    dict(key="glass-orchard", title="The Glass Orchard", year=2016, minutes=116, known=21000, genres=["Science Fiction"], about="Apples that nobody can drop."),
    dict(key="glass-orchard-short", title="The Glass Orchard", year=2016, minutes=9, known=3, genres=["Drama"], about="A student film about an apple."),
    # The same, and nobody knows either.
    dict(key="quiet-ferry-one", title="The Quiet Ferry", year=2011, minutes=95, known=14, genres=["Drama"], about="It crosses at night."),
    dict(key="quiet-ferry-two", title="The Quiet Ferry", year=2011, minutes=88, known=9, genres=["Drama"], about="It does not cross at all."),
    dict(key="days-of-drizzle", title="(700) Days of Drizzle", year=2009, minutes=95, known=9000, genres=["Romance"], about="He counted."),
    dict(key="days-of-drizzle-2016", title="Days of Drizzle", year=2016, minutes=81, known=12, genres=["Drama"], about="She did not."),
    dict(key="deja-lune", title="Déjà Lune", year=2022, minutes=102, language="fr", country="FR", known=700, genres=["Drama"], about="The same moon, again."),
    # Shown at a festival the year before.
    dict(key="fernside-story", title="Fernside Story", year=2014, minutes=89, known=3100, genres=["Thriller"], about="Eight guests and one door too many."),
    dict(key="fernside-story-1961", title="Fernside Story", year=1961, minutes=90, known=40, genres=["Drama"], about="Two guests."),
    dict(key="cameras-in-fernside", title="Lamps and Cameras in Fernside", year=2009, minutes=6, known=5, genres=["Comedy"], about="A walk with a camera."),
    # A name that more films have than one page of a list holds.
    dict(key="moss-1977", title="Moss", year=1977, minutes=88, known=1400, genres=["Fantasy"], about="The one with the piano."),
] + [dict(key="moss-{}".format(y), title="Moss", year=y, minutes=90, known=2000 + y, genres=["Drama"], about="Another one.") for y in range(1990, 2014)]

SHOWS = [
    # The only one called just that, and it is not the one people have in a folder of that name. Two others are, a season each.
    dict(key="attic-2023", title="The Attic", minutes=40, language="zh", country="CN", genres=["Drama"], network="Tokai Eight", seasons=[16], first=["2023-02-01"], every=1, status="Ended", numbered=True, about="A family and its attic."),
    dict(key="attic-fernside", title="The Attic of Fernside House", minutes=55, genres=["Drama"], web="Fernway+", seasons=[10], first=["2018-10-12"], every=0, status="Ended", about="Five children and a staircase that is one step longer at night."),
    dict(key="attic-marsh", title="The Attic of Marsh Manor", minutes=52, genres=["Drama"], web="Fernway+", seasons=[9], first=["2020-10-09"], every=0, status="Ended", about="Another house, and the same makers."),
    dict(key="kt-moss", title="K.T. Moss", minutes=22, genres=["Comedy"], network="Meridian Six", seasons=[13, 8], first=["2018-02-01", "2019-03-07"], every=7, status="Ended", about="She teaches botany, reluctantly."),
    dict(key="guild-of-lamps", title="Aunt Ida's Guild of L.A.M.P.S.", minutes=43, genres=["Adventure"], network="Meridian Six", seasons=[8], first=["2013-09-24"], every=7, status="Ended", about="They keep the lights on."),
    dict(key="regatta-nine", title="Regatta 9: Race to the Pier", minutes=40, genres=["Drama"], type="Documentary", web="Fernway+", seasons=[10, 10], first=["2019-03-08", "2020-02-28"], every=0, status="Running", about="Nine boats, and one pier."),
    dict(key="umbrella-slayer", title="Umbrella Slayer", original="傘の刃", romaji="Kasa no Yaiba", minutes=24, language="ja", country="JP", genres=["Anime"], type="Animation", anime=True, network="Tokai Eight", seasons=[12], first=["2019-04-06"], every=7, status="Running", about="It rains, and he is tired of it."),
    dict(key="lamp-street-us", title="Lamp Street", minutes=60, genres=["Drama"], network="Meridian Six", seasons=[8, 8], first=["2019-06-16", "2022-01-09"], every=7, status="Running", about="A street in Ohio."),
    dict(key="lamp-street-il", title="Lamp Street", minutes=30, language="he", country="IL", genres=["Drama"], network="Kanal Fjord", seasons=[10], first=["2012-11-30"], every=7, status="Ended", numbered=True, about="A street in Haifa."),
    dict(key="ruthless-gardeners", title="Ruthless Gardeners", minutes=45, genres=["Nature"], type="Documentary", web="Fernway+", seasons=[5], first=["2020-02-16"], every=7, status="Ended", about="How the hedges were won."),
    # Four with one name, and nobody has names for their episodes.
    dict(key="isle-of-hearts-2005", title="Isle of Hearts", minutes=60, country="GB", genres=["Romance"], type="Reality", network="Northern Four", seasons=[6, 6], first=["2005-07-10", "2006-07-17"], every=1, status="Ended", numbered=True, about="The first one."),
    dict(key="isle-of-hearts-2015", title="Isle of Hearts", minutes=60, country="GB", genres=["Romance"], type="Reality", network="Northern Four", seasons=[9, 10, 12, 12, 12], first=["2015-06-07", "2016-05-30", "2017-06-05", "2018-06-04", "2019-06-03"], every=1, status="Running", numbered=True, about="The one that never ends."),
    dict(key="isle-of-hearts-2019", title="Isle of Hearts", minutes=60, genres=["Romance"], type="Reality", network="Meridian Six", seasons=[9, 9], first=["2019-07-09", "2020-08-24"], every=1, status="Running", numbered=True, about="The one overseas."),
    # The folder of the newer one says the year of its second season.
    dict(key="boatyard-1997", title="Boatyard", original="舟屋", minutes=25, language="ja", country="JP", genres=["Anime"], type="Animation", anime=True, network="Tokai Eight", seasons=[10], first=["1997-10-07"], every=7, status="Ended", about="A boat is built."),
    dict(key="boatyard-2012", title="Boatyard", original="舟屋", minutes=25, language="ja", country="JP", genres=["Anime"], type="Animation", anime=True, network="Tokai Eight", seasons=[6, 12], first=["2012-02-04", "2016-07-01"], every=7, status="Ended", about="It is built again."),
    dict(key="moor", title="Moor", minutes=50, language="de", country="DE", genres=["Drama"], web="Fernway+", seasons=[4], first=["2017-12-01"], every=0, status="Ended", numbered=True, about="Nobody leaves the village."),
    dict(key="the-moor", title="The Moor", minutes=50, country="GB", genres=["Drama"], network="Northern Four", seasons=[4], first=["2024-01-10"], every=7, status="Ended", numbered=True, about="Nobody arrives."),
    dict(key="slow-lamps-2099", title="Slow Lamps 2099", minutes=50, genres=["Science-Fiction"], web="Fernway+", seasons=[4], first=["2025-02-03"], every=7, status="Ended", about="They are still slow."),
    # A list knows it by the name it has at home, and by no other. A media server that somebody set right has the number of it.
    dict(key="riksby", title="Riksby", minutes=60, language="da", country="DK", genres=["Drama"], network="Kanal Fjord", seasons=[4, 4], first=["1994-11-24", "1997-10-03"], every=7, status="Ended", about="A hospital that was built on a bog."),
    # The same, but TMDB knows what it is called abroad.
    dict(key="nordmere", title="Nordmere", abroad="The Northern Lake", minutes=58, language="no", country="NO", genres=["Drama"], network="Kanal Fjord", seasons=[6], first=["1996-01-14"], every=7, status="Ended", about="A lake that is on no map."),
    dict(key="ward-2025", title="The Ward", minutes=60, genres=["Drama"], network="Meridian Six", seasons=[6], first=["2025-03-02"], every=7, status="Ended", about="A hospital that was not."),
    # A show of two seasons, and another one by the same makers that people have in its folder as the second.
    dict(key="night-ferry", title="The Night Ferry", minutes=50, genres=["Drama"], network="Northern Four", seasons=[6, 6], first=["2016-02-02", "2018-02-06"], every=7, status="Ended", about="It leaves at eleven, and nobody saw it come back."),
    dict(key="night-ferry-marsh", title="The Night Ferry: Marsh Line", minutes=50, genres=["Drama"], network="Northern Four", seasons=[6], first=["2020-02-04"], every=7, status="Ended", about="Another crossing, and other passengers."),
]
