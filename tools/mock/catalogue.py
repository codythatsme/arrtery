"""Every film, show and person in the mock server. All of it is invented.

Dates that matter are relative to `birth`, the moment the mock server began, so there is always an episode about to
air, a season that landed three days ago and a film that is still only in cinemas.
"""
import datetime
import random
import re
import zoneinfo

from . import namesakes

DAY = 86400

# key, title, year, minutes, language, country, genres, about, and then by name:
#   original, romaji, aliases [(country, title)], cinema / home: days from birth (a year means a fixed date)
FILMS = [
    dict(key="lighthouse-accountant", title="The Lighthouse Accountant", year=2021, minutes=104, genres=["Comedy", "Drama"],
         about="A tax inspector is sent to audit the last staffed lighthouse on the coast, and finds the light has been claiming expenses."),
    dict(key="nine-quiet-engines", title="Nine Quiet Engines", year=2019, minutes=128, genres=["Science Fiction"],
         about="The crew of a freighter wakes to find that every engine is running and none of them make a sound."),
    dict(key="marrow-and-tin", title="Marrow & Tin", year=2023, minutes=97, genres=["Comedy"],
         about="Two rival greengrocers enter the same village brass band.", aliases=[("DE", "Kürbis und Blech")]),
    dict(key="ice-factory", title="Children of the Ice Factory", original="Børnene fra Isfabrikken", year=2018, minutes=111,
         language="da", country="DK", genres=["Drama"],
         about="In a town where summer has been cancelled, three sisters keep the ice factory running out of habit."),
    dict(key="last-chimney-sweep", title="The Last Chimney Sweep", original="Le Dernier Fumiste", year=2016, minutes=94,
         language="fr", country="FR", genres=["Comedy", "Drama"], aliases=[("DE", "Der letzte Schornsteinfeger")],
         about="Paris has gone electric. Anatole has not."),
    dict(key="whale-post-office", title="The Whale Post Office", original="鯨の郵便局", romaji="Kujira no Yubinkyoku", year=2020,
         minutes=89, language="ja", country="JP", genres=["Animation", "Family"],
         about="Letters posted into the sea are always delivered, only not always this century."),
    dict(key="two-moons", title="Two Moons over Kessel", original="Zwei Monde über Kessel", year=2022, minutes=117, language="de",
         country="DE", genres=["Mystery"], about="The second moon appears on a Tuesday. By Friday it has opened an office."),
    dict(key="week-without-thursdays", title="A Week Without Thursdays", year=2024, minutes=101, genres=["Comedy", "Fantasy"],
         about="Everybody agrees that something is missing, but nobody can find it in the calendar."),
    # Two different films with one name: only the year tells them apart.
    dict(key="harbour-nine-2017", title="Harbour Nine", year=2017, minutes=99, genres=["Thriller"],
         about="A night watchman counts the containers. There is one more every hour."),
    dict(key="harbour-nine-2025", title="Harbour Nine", year=2025, minutes=121, genres=["Thriller", "Action"],
         about="The harbour has been automated. Something in it still clocks in at nine."),
    dict(key="unlikely-orchard", title="The Unlikely Orchard", year=2015, minutes=108, genres=["Drama", "Family"],
         about="A retired signalman plants four hundred trees beside a line that no longer runs."),
    # A number where a year might be.
    dict(key="1987-kilometres", title="1987 Kilometres", year=2022, minutes=113, genres=["Drama", "Adventure"],
         about="A father, a daughter, and a bus that refuses to turn left."),
    dict(key="grandmother-moon", title="Grandmother Versus the Moon", year=2024, minutes=92, genres=["Family", "Science Fiction"],
         about="The tides have been rude lately. Nan has written a letter."),
    dict(key="slow-thunder", title="Slow Thunder", year=2013, minutes=126, genres=["Action"],
         about="The storm moves at walking pace. So do the people it follows."),
    dict(key="slow-thunder-2", title="Slow Thunder 2: Slightly Faster", year=2016, minutes=131, genres=["Action"],
         about="It is back, and it has learned to jog."),
    dict(key="copperwing", title="Copperwing", year=2025, minutes=118, genres=["Fantasy", "Adventure"],
         about="A clockmaker's apprentice repairs a bird that was never alive, and it asks for wages."),
    dict(key="dr-ampersand", title="Dr. Ampersand's Last Lecture", year=2011, minutes=87, genres=["Comedy"],
         about="The professor of connecting things is retiring. Everything starts to come apart."),
    dict(key="what-the-kelp-knew", title="What the Kelp Knew", year=2023, minutes=78, genres=["Documentary"],
         about="Four years with the scientists who listen to a forest nobody can stand in."),
    dict(key="up-down-strange", title="Up, Down, Strange", year=2020, minutes=106, genres=["Comedy", "Science Fiction"],
         about="Three lift engineers discover a floor between floors."),
    dict(key="cartographers-apology", title="The Cartographer's Apology", year=2009, minutes=139, genres=["Drama", "History"],
         about="He drew an island that was not there. People moved to it."),
    dict(key="button-museum", title="Midnight at the Button Museum", year=2025, minutes=95, genres=["Mystery", "Comedy"],
         about="Somebody has stolen one button. Unfortunately it was holding something closed."),
    dict(key="o", title="Ö", year=2014, minutes=82, language="sv", country="SE", genres=["Drama"],
         about="One island, one letter, no ferry until spring."),
    dict(key="fold-a-map", title="Fifty Ways to Fold a Map", year=2012, minutes=103, genres=["Romance", "Comedy"],
         about="Two people get lost on purpose, separately, at the same time."),
    # In cinemas now; at home in nine days.
    dict(key="tomorrows-bread", title="Tomorrow's Bread", cinema=-40, home=9, minutes=110, genres=["Drama"],
         about="The baker's ovens finish before she lights them."),
    # Not out anywhere yet.
    dict(key="paper-astronaut", title="The Paper Astronaut", cinema=33, home=95, minutes=124, genres=["Animation", "Science Fiction"],
         about="Folded once, she could fly. Folded twice, she could steer."),
    # What a household has collected over the years. Nothing special about them, except that there are many.
    dict(key="seven-umbrellas", title="Seven Umbrellas for Edith", year=2010, minutes=98, genres=["Comedy", "Drama"],
         about="Edith has never lost an umbrella. This week seven strangers bring one back."),
    dict(key="reluctant-volcano", title="The Reluctant Volcano", year=2017, minutes=102, genres=["Family", "Adventure"],
         about="The island has sold every ticket. The volcano would rather not."),
    dict(key="salt-winter-king", title="Salt for the Winter King", year=2014, minutes=134, genres=["Fantasy"],
         about="The roads are frozen, the king is frozen, and only one of them can be salted."),
    dict(key="parallel-parking", title="The Parallel Parking Champion", year=2019, minutes=91, genres=["Comedy"],
         about="She has never missed a space. Then somebody moves the street."),
    dict(key="polite-invasion", title="A Polite Invasion", year=2021, minutes=107, genres=["Science Fiction", "Comedy"],
         about="They come in peace, wipe their feet, and will not leave."),
    dict(key="understudys-understudy", title="The Understudy's Understudy", year=2008, minutes=96, genres=["Comedy"],
         about="Everybody in front of him in the queue has a cold."),
    dict(key="night-bus-vermilion", title="Night Bus to Vermilion", year=2018, minutes=110, genres=["Thriller"],
         about="Nine passengers, eight tickets, and no stop until morning."),
    dict(key="eleven-percent-rain", title="Eleven Percent Rain", year=2020, minutes=88, genres=["Romance"],
         about="A weather presenter is wrong once, about the one day that mattered."),
    dict(key="pemberly-sky", title="Mr. Pemberly Repairs the Sky", year=2005, minutes=93, genres=["Family", "Fantasy"],
         about="There is a crack above the allotments, and he has a ladder."),
    dict(key="small-regrets", title="The Museum of Small Regrets", year=2022, minutes=119, genres=["Drama"],
         about="Admission is free. You leave something at the desk."),
    dict(key="gravelmouth", title="Gravelmouth", year=2016, minutes=101, genres=["Thriller", "Crime"],
         about="A quarry town keeps its secrets by weight."),
    dict(key="slowest-getaway", title="The Slowest Getaway", year=2012, minutes=99, genres=["Crime", "Comedy"],
         about="They robbed the bank of a canal village. By boat."),
    dict(key="ferry-sleeps", title="Where the Ferry Sleeps", year=2019, minutes=105, genres=["Mystery"],
         about="Every night it ties up on the wrong side of the river."),
    dict(key="cinnamon-detective", title="The Cinnamon Detective", year=2023, minutes=94, genres=["Family", "Crime"],
         about="A baker's daughter can tell who was in a room by what they had for breakfast."),
    dict(key="arlo-penn", title="The Unfinished Bridge of Arlo Penn", year=2007, minutes=142, genres=["History", "Drama"],
         about="Thirty years, two riverbanks, one very long argument."),
    dict(key="moonlight-plumbing", title="Moonlight Plumbing", year=2011, minutes=97, genres=["Comedy"],
         about="By day he mends taps. By night he finds out where the water goes."),
    dict(key="weight-of-postcards", title="The Weight of Postcards", year=2015, minutes=112, genres=["Drama"],
         about="A postman retires with one card he could never deliver."),
    dict(key="antarctica-continued", title="Antarctica, Continued", year=2021, minutes=84, genres=["Documentary"],
         about="What the ice is doing now that everybody has gone home."),
    dict(key="who-moved-the-horizon", title="Who Moved the Horizon?", year=2013, minutes=100, genres=["Comedy", "Mystery"],
         about="Two surveyors measure the same field and get different planets."),
    dict(key="quarter-past-never", title="Quarter Past Never", year=2018, minutes=115, genres=["Science Fiction"],
         about="The station clock has stopped, and so has everybody on platform four."),
    dict(key="red-ferryman", title="The Red Ferryman", original="Den Røde Færgemand", year=2012, minutes=106, language="da", country="DK", genres=["Crime"],
         about="He asks no questions and takes exact change."),
    dict(key="madame-vire", title="Madame Vire's Clocks", original="Les Horloges de Madame Vire", year=2009, minutes=92, language="fr", country="FR",
         genres=["Comedy", "Romance"], about="Forty clocks, and she is late for every one of them."),
    dict(key="paper-lighthouse", title="The Paper Lighthouse", original="El Faro de Papel", year=2017, minutes=103, language="es", country="ES", genres=["Drama"],
         about="He folds a light for every ship that does not come."),
    dict(key="brennau", title="The Clockwork of Brennau", original="Das Uhrwerk von Brennau", year=2010, minutes=125, language="de", country="DE", genres=["Mystery", "History"],
         about="The town runs to the second. On Sunday a second is missing."),
    dict(key="small-hours", title="Small Hours, Large Hats", year=2024, minutes=108, genres=["Comedy"],
         about="A milliner opens at midnight, and the customers are taller than expected."),
    dict(key="lantern-smugglers", title="The Lantern Smugglers", year=2003, minutes=124, genres=["Adventure"],
         about="In a town where the dark is taxed, light comes in by boat."),
    dict(key="marmalade-offensive", title="The Marmalade Offensive", year=2006, minutes=108, genres=["War", "Comedy"],
         about="Two villages, one orange tree, no winners."),
    dict(key="tram-5", title="The Ballad of Tram 5", year=2014, minutes=95, genres=["Music", "Drama"],
         about="The line is closing. The driver writes it a song with nine stops."),
    dict(key="nobody-told-the-mountain", title="Nobody Told the Mountain", year=2022, minutes=121, genres=["Adventure", "Drama"],
         about="The map says pass. The mountain has not read it."),
    dict(key="thirteen-chairs", title="Thirteen Chairs Too Many", year=2001, minutes=90, genres=["Comedy"],
         about="A wedding, a seating plan, and a family that multiplies."),
    dict(key="cloud-inspector", title="The Cloud Inspector", year=2015, minutes=104, genres=["Fantasy", "Comedy"],
         about="Every cloud needs a permit. This one has a forged one."),
    dict(key="underwater-piano", title="The Underwater Piano", year=2020, minutes=95, genres=["Music", "Mystery"],
         about="It was lost with the ship. It has been tuned since."),
    dict(key="good-evening-machine", title="Good Evening, Machine", year=2023, minutes=116, genres=["Science Fiction", "Drama"],
         about="A night porter and a lift that would like to see the ground floor."),
    dict(key="cartwheel-season", title="Cartwheel Season", year=2008, minutes=89, genres=["Family"],
         about="A travelling circus is stuck in a town with no sense of humour."),
    dict(key="dust-never-lands", title="Dust Never Lands", year=1998, minutes=129, genres=["Western"],
         about="The sheriff counts three strangers and four horses."),
    dict(key="second-best-detective", title="The Second Best Detective", year=2004, minutes=102, genres=["Crime", "Comedy"],
         about="The best one is on holiday."),
    dict(key="second-best-detective-2", title="The Second Best Detective Returns", year=2009, minutes=106, genres=["Crime", "Comedy"],
         about="The best one is back, and is the suspect."),
    # Begins with a year that has not come yet.
    dict(key="2041-long-weekend", title="2041: The Long Weekend", year=2019, minutes=109, genres=["Science Fiction"],
         about="Monday has been postponed until further notice."),
]

# seasons: how many episodes in each. first: when each season starts, in days from birth, or a fixed day.
# every: days between episodes (0 = all at once).
SHOWS = [
    # Airs next a quarter of an hour after the mock server begins, and weekly around it.
    dict(key="tidewater-office", title="The Tidewater Office", minutes=44, genres=["Drama", "Comedy"], network="Meridian Six",
         seasons=[10, 10, 10], first=[-756, -392, -21], every=7, status="Running", unknown_after=(3, 8),
         about="The tide table office is the only department still open, and the sea has started filing complaints."),
    dict(key="kettle-and-co", title="Kettle & Co.", minutes=28, genres=["Comedy"], network="Meridian Six",
         seasons=[8, 8, 8], first=["2009-09-14", "2010-09-13", "2011-09-12"], every=7, status="Ended", aliases=[("DE", "Teekessel und Partner")],
         about="A small firm repairs kettles in a town that has quietly switched to coffee."),
    # Daily: known by its date. One season a year on TVmaze, one long season on TMDB.
    dict(key="late-with-odalys", title="Late with Odalys Finch", minutes=42, genres=["Talk Show"], network="Meridian Six", type="Talk Show",
         daily=(45, 10), status="Running", time="23:35",
         about="Interviews with people who would rather have stayed in, five nights a week."),
    # Two seasons on TVmaze, one of 24 on TMDB, and releases count 1 to 24 as well.
    dict(key="paper-comets", title="Paper Comets", original="紙の彗星", romaji="Kami no Suisei", minutes=24, language="ja", country="JP",
         genres=["Anime", "Science-Fiction"], type="Animation", network="Tokai Eight", anime=True, tmdb="one-season",
         seasons=[12, 12], first=[-430, -160], every=7, status="To Be Determined", time="23:00",
         aliases=[("US", "Paper Comets: Second Fold", 2)],
         about="Pilots fold their own aircraft each morning and unfold them each night. One will not unfold."),
    # Two shows with one name.
    dict(key="glass-parish-2008", title="The Glass Parish", minutes=58, genres=["Drama", "Mystery"], network="Northern Four", country="GB",
         seasons=[6, 6], first=["2008-10-02", "2010-01-07"], every=7, status="Ended",
         about="A vicar arrives in a village where every window faces inwards."),
    dict(key="glass-parish-2021", title="The Glass Parish", minutes=51, genres=["Drama", "Mystery"], network="Meridian Six",
         seasons=[8, 8], first=["2021-03-04", -212], every=7, status="Running", scene_year=2021,
         about="The American version. There are more windows, and more people behind them."),
    dict(key="halvorsens-hage", title="Halvorsens hage", english="Halvorsen's Garden", minutes=46, language="no", country="NO",
         genres=["Crime"], network="Kanal Fjord", seasons=[6], first=["2023-01-08"], every=7, status="Ended",
         about="A gardener keeps finding other people's secrets at spade depth."),
    # Between seasons.
    dict(key="sable-junction", title="Sable Junction", minutes=55, genres=["Western", "Drama"], network="Meridian Six",
         seasons=[10, 10, 10, 10], first=["2022-04-03", "2023-04-02", -640, 150], every=7, status="Running",
         about="The railway forgot the town. The town did not forget the railway."),
    dict(key="eleven-doors-down", title="Eleven Doors Down", minutes=61, genres=["Thriller"], network="Northern Four", country="GB",
         seasons=[6], first=["2019-11-03"], every=7, status="Ended",
         about="Number eleven has a new neighbour, and number twelve does not remember building a wall."),
    # A whole season at once, three days ago. On a web channel, so there is no time of day.
    dict(key="moth-department", title="The Moth Department", minutes=49, genres=["Science-Fiction", "Crime"], web="Fernway+",
         seasons=[8, 8], first=[-368, -3], every=0, status="Running",
         about="A night-shift police unit handles the cases that only come out when the lights are on."),
    # With specials.
    dict(key="beekeepers-route-9", title="Beekeepers of Route 9", minutes=43, genres=["Nature"], type="Documentary", network="Longfield",
         seasons=[8], first=["2024-05-06"], every=7, specials=["2024-07-15", "2024-12-20"], status="Running",
         about="One road, eleven hives, and a dispute about whose clover it is."),
    # Short episodes that are released two at a time.
    dict(key="quillfeather", title="Quillfeather", minutes=11, genres=["Children", "Comedy"], type="Animation", network="Longfield",
         seasons=[20, 20], first=["2022-02-07", "2023-02-06"], every=3, status="Ended", pairs=True,
         about="A porcupine opens a stationery shop. Nothing stays unpunctured."),
    dict(key="casa-del-reloj", title="La Casa del Reloj", english="The Clock House", minutes=52, language="es", country="ES",
         genres=["Drama", "Mystery"], network="Canal Norte", seasons=[10, 10], first=["2020-10-01", "2022-01-13"], every=7,
         status="Ended", aliases=[("US", "The Clock House")],
         about="Each room keeps its own time. The family only meets in the hall."),
    # TVmaze counts the pilot as episode 1. TMDB and most releases do not.
    dict(key="orbital-janitors", title="Orbital Janitors", minutes=22, genres=["Comedy", "Science-Fiction"], network="Meridian Six",
         seasons=[11], first=["2025-01-09"], every=7, status="Ended", tmdb="no-pilot",
         about="Somebody has to mop the space station, and gravity is not helping."),
    # Renewed, with no dates and no episodes.
    dict(key="nowhere-street", title="North of Nowhere Street", minutes=47, genres=["Drama"], network="Northern Four", country="GB",
         seasons=[8, 0], first=["2025-02-02", None], every=7, status="To Be Determined",
         about="A postwoman discovers that her round has one more street than the map."),
    # Three that the two lists cut up differently, as they do with real ones.
    # A season with three months in the middle: one season of 16 on TVmaze, two of 8 on TMDB.
    dict(key="winter-timetable", title="The Winter Timetable", minutes=47, genres=["Drama"], network="Meridian Six",
         seasons=[8, 16, 8], first=["2022-01-11", "2023-01-10", "2024-04-02"], every=7, pause=(2, 8, 90), status="Ended", tmdb="halves",
         about="Every train is on time, and nobody can say whose time it is."),
    # A contest that is held every year: seasons 1 to 3 on TVmaze, 2022 to 2024 on TMDB.
    dict(key="marrow-contest", title="The Great Marrow Contest", minutes=58, genres=["Food"], type="Reality", network="Northern Four", country="GB",
         seasons=[6, 6, 6], first=["2022-08-02", "2023-08-01", "2024-08-06"], every=7, status="Ended", tmdb="by-year",
         about="Twelve gardeners, one village hall, and a tape measure that takes sides."),
    # Drawn and long: three seasons on TVmaze, two of another length on TMDB, and most people count from the very first.
    dict(key="captain-umbrella", title="Captain Umbrella", original="傘船長", romaji="Kasa Sencho", minutes=24, language="ja", country="JP",
         genres=["Anime", "Adventure"], type="Animation", network="Tokai Eight", anime=True, tmdb="arcs",
         seasons=[13, 13, 12], first=["2021-04-03", "2021-10-02", "2022-07-02"], every=7, status="Ended", time="18:00",
         about="The sea is full of rain, and he has the only umbrella."),
]

# Who watches. The first one owns the Plex server.
PEOPLE = [
    dict(key="rowan", name="Rowan Hale", username="rowanhale", owner=True),
    dict(key="imke", name="Imke Osei", username="imke.osei"),
    dict(key="teodor", name="Teodor Vance", username="teodorv"),
    dict(key="sunniva", name="Sunniva Pell", username="sunnivapell"),
    dict(key="mirele", name="Mirele Dask", username="mireledask"),
]

FIRST = "Odalys Petra Milo Anselm Brisa Corin Dagny Elio Fenna Gideon Hester Ilse Jorun Kasimir Liesl Marek Nadia Orla Pascoe Quill Runa Silas Tamsin Ulric Vesna Wilf".split()
LAST = "Finch Vandervoort Achterberg Marsh Oduya Pellegrin Quist Ravn Sorley Thackeray Umber Vossberg Wexcombe Yarrow Zelle Abernethy Birch Cardew Dunmore Eskola".split()
ADJECTIVE = "Borrowed Second Crooked Patient Hollow Salted Paper Missing Upside-Down Reluctant Copper Late Quiet Folded Unposted Counterfeit Distant Ninth Wooden Forgotten".split()
NOUN = "Ladder Lantern Umbrella Ledger Staircase Kettle Weather Orchard Signal Teaspoon Ferry Alibi Piano Harvest Keyhole Anchor Postcard Chimney Compass Inheritance".split()

COUNTRIES = {"US": ("United States", "America/New_York"), "GB": ("United Kingdom", "Europe/London"), "DK": ("Denmark", "Europe/Copenhagen"),
             "FR": ("France", "Europe/Paris"), "JP": ("Japan", "Asia/Tokyo"), "DE": ("Germany", "Europe/Berlin"),
             "SE": ("Sweden", "Europe/Stockholm"), "IL": ("Israel", "Asia/Jerusalem"), "CN": ("China", "Asia/Shanghai"), "NO": ("Norway", "Europe/Oslo"), "ES": ("Spain", "Europe/Madrid")}
LANGUAGES = {"en": "English", "da": "Danish", "fr": "French", "ja": "Japanese", "de": "German", "sv": "Swedish", "no": "Norwegian",
             "es": "Spanish", "he": "Hebrew", "zh": "Chinese"}


class Unit:
    """One film or one episode."""
    def __init__(self, title, season=None, episode=None, name="", airs=None, day="", absolute=None, special=False, tmdb=None, ident=0):
        self.title, self.season, self.episode, self.name = title, season, episode, name
        self.airs, self.day, self.absolute, self.special = airs, day, absolute, special
        self.tmdb = tmdb if tmdb is not None else (season, episode)    # how TMDB counts it: (season, episode)
        self.ident = ident

    @property
    def minutes(self):
        return self.title.minutes

    @property
    def key(self):
        if self.season is None:
            return self.title.key
        return "{}/{}".format(self.title.key, "s{:02d}e{:02d}".format(*self.tmdb) if self.special
                              else "s{:02d}e{:02d}".format(self.season, self.episode))


class Title:
    kind = "film"
    original = english = romaji = abroad = None
    language, country = "en", "US"
    aliases = ()

    def __init__(self, number, data):
        self.number = number
        for k, v in data.items():
            setattr(self, k, v)
        self.original = self.original or self.title
        # Far outside the ranges the real services use today.
        base = (9_000_000 if self.kind == "film" else 9_500_000) + number
        self.tmdb_id, self.tvdb_id, self.tvmaze_id = base, 8_900_000 + number, 900_000 + number
        self.imdb_id = "tt{}".format((99_000_000 if self.kind == "film" else 99_500_000) + number)
        luck = random.Random(self.key)
        self.cast = ["{} {}".format(a, b) for a, b in zip(luck.sample(FIRST, 6), luck.sample(LAST, 6))]
        self.rating = round(luck.uniform(5.4, 8.9), 1)
        self.popular = round(luck.uniform(3, 90), 3)
        self.votes = data.get("known", int(self.popular * 40))
        if "known" in data:
            self.popular = round(self.votes / 40, 3)

    def names(self):
        """Every name it goes by, without repeats."""
        out = [self.title, self.original, self.english, self.romaji] + [a[1] for a in self.aliases]
        return list(dict.fromkeys(n for n in out if n))


class Film(Title):
    def __init__(self, number, data, birth):
        super().__init__(number, data)
        if "cinema" in data:
            self.cinema, self.home = birth + data["cinema"] * DAY, birth + data["home"] * DAY
            self.year = datetime.datetime.fromtimestamp(self.cinema, datetime.timezone.utc).year
        else:
            luck = random.Random(self.key + "dates")
            self.cinema = _day("{}-{:02d}-{:02d}".format(self.year, luck.randint(1, 8), luck.randint(1, 28)))
            self.home = self.cinema + luck.randint(45, 110) * DAY
        self.units = [Unit(self, ident=self.tmdb_id)]


class Show(Title):
    kind = "show"
    daily = web = network = scene_year = unknown_after = tmdb = pause = None      # pause: (season, after which episode, days)
    type, time, specials, pairs, anime, numbered, called = "Scripted", "21:00", (), False, False, False, ()

    def __init__(self, number, data, birth):
        how = data.pop("tmdb", None)
        super().__init__(number, data)
        self.tmdb_style = how
        self.zone = zoneinfo.ZoneInfo(COUNTRIES[self.country][1])
        self.units = []
        # The first ones are `called` just so.
        names, own = _episode_names(self.key), iter(self.called)
        if self.daily:
            self._daily(birth)
        else:
            absolute = 0
            for s, (count, start) in enumerate(zip(self.seasons, self.first), 1):
                for e in range(1, count + 1):
                    absolute += 1
                    rest = self.pause[2] if self.pause and s == self.pause[0] and e > self.pause[1] else 0
                    at = self._airs(start, (e - 1) * self.every + rest, birth)
                    if self.unknown_after and (s, e) > self.unknown_after:
                        at = None
                    tm = (s, e)
                    if how == "one-season":
                        tm = (1, absolute)
                    elif how == "no-pilot":
                        tm = (0, 1) if e == 1 else (1, e - 1)
                    elif how == "halves":
                        ps, pe = self.pause[:2]
                        tm = (s, e) if s < ps or s == ps and e <= pe else (s + 1, e - pe if s == ps else e)
                    elif how == "by-year":
                        tm = (int(self.day(at)[:4]), e)
                    elif how == "arcs":
                        tm = (1, absolute) if absolute <= 20 else (2, absolute - 20)
                    self._add(s, e, next(own, None) or ("Episode {}".format(e) if self.numbered else next(names)), at, absolute, tm)
            for n, start in enumerate(self.specials, 1):
                self._add(1, None, "Special: " + next(names), self._airs(start, 0, birth), None, (0, n), special=True)
        first = min(u.airs for u in self.units if u.airs)
        self.premiered = self.day(first)
        self.year = int(self.premiered[:4])
        last = max(u.airs for u in self.units if u.airs)
        self.ended = self.day(last) if self.status == "Ended" else None

    def _add(self, season, episode, name, at, absolute, tmdb, special=False):
        ident = 9_000_000 + self.number * 1000 + len(self.units)
        self.units.append(Unit(self, season, episode, name, at, self.day(at) if at else "", absolute, special, tmdb, ident))

    def _airs(self, start, after, birth):
        if isinstance(start, str):
            h, m = map(int, self.time.split(":"))
            d = datetime.date.fromisoformat(start) + datetime.timedelta(days=after)
            return datetime.datetime(d.year, d.month, d.day, h, m, tzinfo=self.zone).timestamp()
        # A quarter of an hour after the mock server begins, give or take whole days.
        return (birth // 60) * 60 + 900 + (start + after) * DAY

    def _daily(self, birth):
        back, ahead = self.daily
        today = datetime.datetime.fromtimestamp(birth, self.zone).date()
        luck, count = random.Random(self.key), {}
        for i in range(-back, ahead):
            d = today + datetime.timedelta(days=i)
            if d.weekday() < 5:
                count[d.year] = count.get(d.year, 0) + 1
                running = len(self.units) + 1
                guests = "{} {}, {} {}".format(luck.choice(FIRST), luck.choice(LAST), luck.choice(FIRST), luck.choice(LAST))
                self._add(d.year, count[d.year], guests, self._airs(d.isoformat(), 0, birth), running, (1, running))

    def day(self, at):
        """The date on the wall where it is shown."""
        return datetime.datetime.fromtimestamp(at, self.zone).date().isoformat()

    def season_numbers(self):
        return sorted({u.season for u in self.units} | {i for i, _ in enumerate(getattr(self, "seasons", []), 1)})


def _day(text):
    return datetime.datetime.fromisoformat(text).replace(tzinfo=datetime.timezone.utc).timestamp()


def _episode_names(key):
    luck = random.Random(key + "episodes")
    pairs = [(a, n) for a in ADJECTIVE for n in NOUN]
    luck.shuffle(pairs)
    yield "Pilot"
    for a, n in pairs:
        yield "The {} {}".format(a, n)


def plain(text):
    """For comparing names: small letters and digits only, accents dropped."""
    text = text.lower().replace("&", " and ").translate(FOLD)
    return re.sub(r"[^\w]+", " ", text, flags=re.UNICODE).strip()


FOLD = str.maketrans({"ø": "o", "ö": "o", "å": "a", "ä": "a", "ü": "u", "é": "e", "è": "e", "ñ": "n", "æ": "ae", "ß": "ss", "'": None, "’": None})


class Catalogue:
    def __init__(self, birth):
        self.films = [Film(i, dict(d), birth) for i, d in enumerate(FILMS, 1)]
        self.shows = [Show(i, dict(d), birth) for i, d in enumerate(SHOWS, 1)]
        self.titles = self.films + self.shows
        # Nobody has these but the lists. Their numbers begin far behind, so that the others keep theirs.
        self.namesakes = [Film(i, dict(d), birth) for i, d in enumerate(namesakes.FILMS, 501)] + [Show(i, dict(d), birth) for i, d in enumerate(namesakes.SHOWS, 501)]
        self.known = self.titles + self.namesakes
        self.by_key = {t.key: t for t in self.known}
        self.units = {u.key: u for t in self.known for u in t.units}

    def title(self, key):
        return self.by_key.get(key)

    def unit(self, key):
        """"lighthouse-accountant" or "tidewater-office/s03e04"."""
        return self.units.get(key.lower()) if key else None

    def search(self, words, kind=None):
        """Best first. A name that contains every word matches; so does one with a typo or two."""
        import difflib
        want, found = plain(words), []
        for t in self.known:
            if kind and t.kind != kind:
                continue
            best = 0.0
            for n in map(plain, t.names() + [t.abroad] * bool(t.abroad)):
                if n == want:
                    score = 1.0
                elif want and all(w in n.split() or n.startswith(want) for w in want.split()):
                    score = 0.9 - 0.01 * abs(len(n) - len(want))
                else:
                    score = difflib.SequenceMatcher(None, want, n).ratio() * 0.8
                best = max(best, score)
            if best >= 0.62:
                found.append((best, t))
        return sorted(found, key=lambda x: (-x[0], -x[1].popular))
