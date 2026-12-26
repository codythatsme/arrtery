"""Titles that the lists know and nobody here has: namesakes, short films, and names that are hard to look up.

Nobody posts them, and `/world/titles` does not list them, but `/world/titles/<key>` does. A test puts files for them into a
folder with `files`: `./dev world files folder=… title=attic-fernside as="The Attic/Season {s:02d}/The Attic - S{s:02d}E{e:02d} - {q}.mkv"`.
"""

# As in catalogue.py. `known`: how many people know a film, as TMDB counts votes. `abroad`: a name that only TMDB has. `numbered`: the list knows no names of its episodes. `called`: but these, the first ones.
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
] + [dict(key="moss-{}".format(y), title="Moss", year=y, minutes=90, known=2000 + y, genres=["Drama"], about="Another one.") for y in range(1990, 2014)] + [
    # What is new goes to the end: the numbers of the others stand in old databases.
    # A short that many people know, and a film that few do.
    dict(key="pebble-road-short", title="The Pebble Road", year=2015, minutes=9, known=1200, genres=["Drama"], about="Somebody counts pebbles."),
    dict(key="pebble-road", title="The Pebble Road", year=2015, minutes=101, known=18, genres=["Drama"], about="Somebody walks on them."),
    # The only one of its name, a year off, and nobody means it.
    dict(key="gannet-bay", title="Gannet Bay", year=2017, minutes=9, known=30, genres=["Documentary"], about="Gannets."),
    dict(key="winter-crossing", title="The Winter Crossing", year=2016, minutes=104, known=900, genres=["Drama"], about="It was sold as something else."),
    # The one that everybody knows, and the one that somebody has.
    dict(key="lodge-keeper", title="The Lodge Keeper", year=2014, minutes=100, known=15000, genres=["Thriller"], about="He has all the keys."),
    dict(key="lodge-keeper-lesser", title="The Lodge Keeper", year=2014, minutes=92, known=11, genres=["Drama"], about="He has lost one."),
    dict(key="slate-runner", title="Slate Runner", year=2014, minutes=97, known=800, genres=["Action"], about="The first one."),
    dict(key="cobble-nights", title="Cobble Nights", year=2016, minutes=88, known=70, genres=["Drama"], about="It is always late there."),
]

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
    # A show and what other countries made of it, under the same name and more. The list does not say where the second pair is from.
    dict(key="larder", title="Larder", minutes=45, genres=["Food"], type="Reality", network="Meridian Six", seasons=[8], first=["2024-01-08"], every=1, status="Running", numbered=True, about="Who took the jam?"),
    dict(key="larder-usa", title="Larder: USA", minutes=45, genres=["Food"], type="Reality", web="Fernway+", seasons=[9], first=["2025-02-03"], every=1, status="Running", numbered=True, about="Who took the jelly?"),
    dict(key="cellar", title="Cellar", minutes=45, genres=["Food"], type="Reality", web="Fernway+", seasons=[8], first=["2023-01-08"], every=1, status="Running", numbered=True, about="Ten people and one key."),
    dict(key="cellar-usa", title="Cellar - USA", minutes=45, genres=["Food"], type="Reality", web="Fernway+", seasons=[9], first=["2025-03-03"], every=1, status="Running", numbered=True, about="Ten more, and the same key."),
    # A new show without names yet, and an old one that has one of its names by accident.
    dict(key="harrow-lane", title="Harrow Lane", minutes=50, country="GB", genres=["Drama"], network="Northern Four", seasons=[6], first=["2025-09-02"], every=7, status="Running", numbered=True, about="Everybody has just moved in."),
    dict(key="harrow-lane-lights", title="Harrow Lane Lights", minutes=50, country="GB", genres=["Drama"], network="Northern Four", seasons=[8], first=["2011-02-08"], every=7, status="Ended", called=["The First Lamp", "The Second Lamp", "The Fog", "The Storm"], about="Nobody moves out."),
    dict(key="love-pier-gb", title="Love Pier", minutes=60, country="GB", genres=["Romance"], type="Reality", network="Northern Four", seasons=[12], first=["2018-06-04"], every=1, status="Ended", numbered=True, called=[None] * 11 + ["The Reunion"], about="Twelve evenings on a pier."),
    dict(key="love-pier-us", title="Love Pier", minutes=60, genres=["Romance"], type="Reality", network="Meridian Six", seasons=[13], first=["2020-07-09"], every=1, status="Ended", numbered=True, about="Thirteen, further west."),
    # The list has no names for the second season yet, and the same contest for children has three of them.
    dict(key="bake-marquee", title="The Bake Marquee", minutes=60, country="GB", genres=["Food"], type="Reality", network="Northern Four", seasons=[4, 4], first=["2023-09-05", "2025-09-02"], every=7, status="Running", numbered=True,
         called=["Sponge Week", "Crust Week", "Pie Week", "The Last Slice"], about="A tent, and twelve ovens."),
    dict(key="bake-marquee-junior", title="The Bake Marquee Junior", minutes=45, country="GB", genres=["Food"], type="Reality", network="Northern Four", seasons=[4], first=["2016-11-07"], every=1, status="Ended", called=["Dessert Week", "Biscuit Week", "Caramel Week", "Final Showdown"],
         about="The same tent, and smaller ovens."),
    # Two drawn shows of one name, as long as each other. The list cuts the old one in two.
    dict(key="captain-gull-1998", title="Captain Gull", minutes=24, language="ja", country="JP", genres=["Anime"], type="Animation", anime=True, network="Tokai Eight", seasons=[13, 13], first=["1998-04-03", "1998-10-02"], every=7, status="Ended", about="He wants his hat back."),
    dict(key="captain-gull-2019", title="Captain Gull", minutes=24, language="ja", country="JP", genres=["Anime"], type="Animation", anime=True, network="Tokai Eight", seasons=[26], first=["2019-04-05"], every=7, status="Ended", about="He has a new hat."),
    dict(key="hildegard", title="Hildegard", minutes=40, language="de", country="DE", genres=["Drama"], network="Kanal Fjord", seasons=[8], first=["2020-01-06"], every=7, status="Ended", about="She does not cook."),
    # A long name, of which people have the beginning on their folder, and another show that begins so too.
    dict(key="the-tin", title="The Tin: Where Ida Moor Kept Her Buttons", minutes=48, genres=["Crime"], type="Documentary", network="Meridian Six", seasons=[5], first=["2012-06-03"], every=7, status="Ended", called=["The Lid", "Ida Cuts a Trailer", "A Free Sample"], about="Five evenings about a tin."),
    dict(key="tin-whistles", title="The Tin Whistles", minutes=25, genres=["Comedy"], network="Northern Four", seasons=[6], first=["2009-03-01"], every=7, status="Ended", about="A band without a drummer."),
    # What everybody else calls the second season is a show of its own on this list, and none of them has a name for an episode.
    dict(key="quiet-boxer-1", title="Quiet Boxer: Round 1", minutes=45, genres=["Drama"], web="Fernway+", seasons=[7], first=["2019-03-08"], every=0, status="Ended", numbered=True, about="Nobody hears him coming."),
    dict(key="quiet-boxer-2", title="Quiet Boxer: Round 2", minutes=45, genres=["Drama"], web="Fernway+", seasons=[7], first=["2023-05-12"], every=0, status="Ended", numbered=True, about="Nobody ever did."),
]
