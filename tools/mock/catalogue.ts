import {
  present,
  take,
  contains,
  compare,
  by,
  range,
  zip,
  enumerate,
  integer,
  roundTo,
  translate,
  addDays,
  weekday,
  localTime,
  airtime,
  similarity,
  Random,
} from './fixtures.ts'
import * as namesakes from './namesakes.ts'

// Every film, show and person in the mock server. All of it is invented.
//
// Dates that matter are relative to `birth`, the moment the mock server began, so there is always an episode about to
// air, a season that landed three days ago and a film that is still only in cinemas.
export const DAY = 86400
export const FILMS = [
  {
    key: 'lighthouse-accountant',
    title: 'The Lighthouse Accountant',
    year: 2021,
    minutes: 104,
    genres: ['Comedy', 'Drama'],
    about:
      'A tax inspector is sent to audit the last staffed lighthouse on the coast, and finds the light has been claiming expenses.',
  },
  {
    key: 'nine-quiet-engines',
    title: 'Nine Quiet Engines',
    year: 2019,
    minutes: 128,
    genres: ['Science Fiction'],
    about:
      'The crew of a freighter wakes to find that every engine is running and none of them make a sound.',
  },
  {
    key: 'marrow-and-tin',
    title: 'Marrow & Tin',
    year: 2023,
    minutes: 97,
    genres: ['Comedy'],
    about: 'Two rival greengrocers enter the same village brass band.',
    aliases: [['DE', 'Kürbis und Blech']],
  },
  {
    key: 'ice-factory',
    title: 'Children of the Ice Factory',
    original: 'Børnene fra Isfabrikken',
    year: 2018,
    minutes: 111,
    language: 'da',
    country: 'DK',
    genres: ['Drama'],
    about:
      'In a town where summer has been cancelled, three sisters keep the ice factory running out of habit.',
  },
  {
    key: 'last-chimney-sweep',
    title: 'The Last Chimney Sweep',
    original: 'Le Dernier Fumiste',
    year: 2016,
    minutes: 94,
    language: 'fr',
    country: 'FR',
    genres: ['Comedy', 'Drama'],
    aliases: [['DE', 'Der letzte Schornsteinfeger']],
    about: 'Paris has gone electric. Anatole has not.',
  },
  {
    key: 'whale-post-office',
    title: 'The Whale Post Office',
    original: '鯨の郵便局',
    romaji: 'Kujira no Yubinkyoku',
    year: 2020,
    minutes: 89,
    language: 'ja',
    country: 'JP',
    genres: ['Animation', 'Family'],
    about: 'Letters posted into the sea are always delivered, only not always this century.',
  },
  {
    key: 'two-moons',
    title: 'Two Moons over Kessel',
    original: 'Zwei Monde über Kessel',
    year: 2022,
    minutes: 117,
    language: 'de',
    country: 'DE',
    genres: ['Mystery'],
    about: 'The second moon appears on a Tuesday. By Friday it has opened an office.',
  },
  {
    key: 'week-without-thursdays',
    title: 'A Week Without Thursdays',
    year: 2024,
    minutes: 101,
    genres: ['Comedy', 'Fantasy'],
    about: 'Everybody agrees that something is missing, but nobody can find it in the calendar.',
  },
  {
    key: 'harbour-nine-2017',
    title: 'Harbour Nine',
    year: 2017,
    minutes: 99,
    genres: ['Thriller'],
    about: 'A night watchman counts the containers. There is one more every hour.',
  },
  {
    key: 'harbour-nine-2025',
    title: 'Harbour Nine',
    year: 2025,
    minutes: 121,
    genres: ['Thriller', 'Action'],
    about: 'The harbour has been automated. Something in it still clocks in at nine.',
  },
  {
    key: 'unlikely-orchard',
    title: 'The Unlikely Orchard',
    year: 2015,
    minutes: 108,
    genres: ['Drama', 'Family'],
    about: 'A retired signalman plants four hundred trees beside a line that no longer runs.',
  },
  {
    key: '1987-kilometres',
    title: '1987 Kilometres',
    year: 2022,
    minutes: 113,
    genres: ['Drama', 'Adventure'],
    about: 'A father, a daughter, and a bus that refuses to turn left.',
  },
  {
    key: 'grandmother-moon',
    title: 'Grandmother Versus the Moon',
    year: 2024,
    minutes: 92,
    genres: ['Family', 'Science Fiction'],
    about: 'The tides have been rude lately. Nan has written a letter.',
  },
  {
    key: 'slow-thunder',
    title: 'Slow Thunder',
    year: 2013,
    minutes: 126,
    genres: ['Action'],
    about: 'The storm moves at walking pace. So do the people it follows.',
  },
  {
    key: 'slow-thunder-2',
    title: 'Slow Thunder 2: Slightly Faster',
    year: 2016,
    minutes: 131,
    genres: ['Action'],
    about: 'It is back, and it has learned to jog.',
  },
  {
    key: 'copperwing',
    title: 'Copperwing',
    year: 2025,
    minutes: 118,
    genres: ['Fantasy', 'Adventure'],
    about: "A clockmaker's apprentice repairs a bird that was never alive, and it asks for wages.",
  },
  {
    key: 'dr-ampersand',
    title: "Dr. Ampersand's Last Lecture",
    year: 2011,
    minutes: 87,
    genres: ['Comedy'],
    about: 'The professor of connecting things is retiring. Everything starts to come apart.',
  },
  {
    key: 'what-the-kelp-knew',
    title: 'What the Kelp Knew',
    year: 2023,
    minutes: 78,
    genres: ['Documentary'],
    about: 'Four years with the scientists who listen to a forest nobody can stand in.',
  },
  {
    key: 'up-down-strange',
    title: 'Up, Down, Strange',
    year: 2020,
    minutes: 106,
    genres: ['Comedy', 'Science Fiction'],
    about: 'Three lift engineers discover a floor between floors.',
  },
  {
    key: 'cartographers-apology',
    title: "The Cartographer's Apology",
    year: 2009,
    minutes: 139,
    genres: ['Drama', 'History'],
    about: 'He drew an island that was not there. People moved to it.',
  },
  {
    key: 'button-museum',
    title: 'Midnight at the Button Museum',
    year: 2025,
    minutes: 95,
    genres: ['Mystery', 'Comedy'],
    about: 'Somebody has stolen one button. Unfortunately it was holding something closed.',
  },
  {
    key: 'o',
    title: 'Ö',
    year: 2014,
    minutes: 82,
    language: 'sv',
    country: 'SE',
    genres: ['Drama'],
    about: 'One island, one letter, no ferry until spring.',
  },
  {
    key: 'fold-a-map',
    title: 'Fifty Ways to Fold a Map',
    year: 2012,
    minutes: 103,
    genres: ['Romance', 'Comedy'],
    about: 'Two people get lost on purpose, separately, at the same time.',
  },
  {
    key: 'tomorrows-bread',
    title: "Tomorrow's Bread",
    cinema: -40,
    home: 9,
    minutes: 110,
    genres: ['Drama'],
    about: "The baker's ovens finish before she lights them.",
  },
  {
    key: 'paper-astronaut',
    title: 'The Paper Astronaut',
    cinema: 33,
    home: 95,
    minutes: 124,
    genres: ['Animation', 'Science Fiction'],
    about: 'Folded once, she could fly. Folded twice, she could steer.',
  },
  {
    key: 'seven-umbrellas',
    title: 'Seven Umbrellas for Edith',
    year: 2010,
    minutes: 98,
    genres: ['Comedy', 'Drama'],
    about: 'Edith has never lost an umbrella. This week seven strangers bring one back.',
  },
  {
    key: 'reluctant-volcano',
    title: 'The Reluctant Volcano',
    year: 2017,
    minutes: 102,
    genres: ['Family', 'Adventure'],
    about: 'The island has sold every ticket. The volcano would rather not.',
  },
  {
    key: 'salt-winter-king',
    title: 'Salt for the Winter King',
    year: 2014,
    minutes: 134,
    genres: ['Fantasy'],
    about: 'The roads are frozen, the king is frozen, and only one of them can be salted.',
  },
  {
    key: 'parallel-parking',
    title: 'The Parallel Parking Champion',
    year: 2019,
    minutes: 91,
    genres: ['Comedy'],
    about: 'She has never missed a space. Then somebody moves the street.',
  },
  {
    key: 'polite-invasion',
    title: 'A Polite Invasion',
    year: 2021,
    minutes: 107,
    genres: ['Science Fiction', 'Comedy'],
    about: 'They come in peace, wipe their feet, and will not leave.',
  },
  {
    key: 'understudys-understudy',
    title: "The Understudy's Understudy",
    year: 2008,
    minutes: 96,
    genres: ['Comedy'],
    about: 'Everybody in front of him in the queue has a cold.',
  },
  {
    key: 'night-bus-vermilion',
    title: 'Night Bus to Vermilion',
    year: 2018,
    minutes: 110,
    genres: ['Thriller'],
    about: 'Nine passengers, eight tickets, and no stop until morning.',
  },
  {
    key: 'eleven-percent-rain',
    title: 'Eleven Percent Rain',
    year: 2020,
    minutes: 88,
    genres: ['Romance'],
    about: 'A weather presenter is wrong once, about the one day that mattered.',
  },
  {
    key: 'pemberly-sky',
    title: 'Mr. Pemberly Repairs the Sky',
    year: 2005,
    minutes: 93,
    genres: ['Family', 'Fantasy'],
    about: 'There is a crack above the allotments, and he has a ladder.',
  },
  {
    key: 'small-regrets',
    title: 'The Museum of Small Regrets',
    year: 2022,
    minutes: 119,
    genres: ['Drama'],
    about: 'Admission is free. You leave something at the desk.',
  },
  {
    key: 'gravelmouth',
    title: 'Gravelmouth',
    year: 2016,
    minutes: 101,
    genres: ['Thriller', 'Crime'],
    about: 'A quarry town keeps its secrets by weight.',
  },
  {
    key: 'slowest-getaway',
    title: 'The Slowest Getaway',
    year: 2012,
    minutes: 99,
    genres: ['Crime', 'Comedy'],
    about: 'They robbed the bank of a canal village. By boat.',
  },
  {
    key: 'ferry-sleeps',
    title: 'Where the Ferry Sleeps',
    year: 2019,
    minutes: 105,
    genres: ['Mystery'],
    about: 'Every night it ties up on the wrong side of the river.',
  },
  {
    key: 'cinnamon-detective',
    title: 'The Cinnamon Detective',
    year: 2023,
    minutes: 94,
    genres: ['Family', 'Crime'],
    about: "A baker's daughter can tell who was in a room by what they had for breakfast.",
  },
  {
    key: 'arlo-penn',
    title: 'The Unfinished Bridge of Arlo Penn',
    year: 2007,
    minutes: 142,
    genres: ['History', 'Drama'],
    about: 'Thirty years, two riverbanks, one very long argument.',
  },
  {
    key: 'moonlight-plumbing',
    title: 'Moonlight Plumbing',
    year: 2011,
    minutes: 97,
    genres: ['Comedy'],
    about: 'By day he mends taps. By night he finds out where the water goes.',
  },
  {
    key: 'weight-of-postcards',
    title: 'The Weight of Postcards',
    year: 2015,
    minutes: 112,
    genres: ['Drama'],
    about: 'A postman retires with one card he could never deliver.',
  },
  {
    key: 'antarctica-continued',
    title: 'Antarctica, Continued',
    year: 2021,
    minutes: 84,
    genres: ['Documentary'],
    about: 'What the ice is doing now that everybody has gone home.',
  },
  {
    key: 'who-moved-the-horizon',
    title: 'Who Moved the Horizon?',
    year: 2013,
    minutes: 100,
    genres: ['Comedy', 'Mystery'],
    about: 'Two surveyors measure the same field and get different planets.',
  },
  {
    key: 'quarter-past-never',
    title: 'Quarter Past Never',
    year: 2018,
    minutes: 115,
    genres: ['Science Fiction'],
    about: 'The station clock has stopped, and so has everybody on platform four.',
  },
  {
    key: 'red-ferryman',
    title: 'The Red Ferryman',
    original: 'Den Røde Færgemand',
    year: 2012,
    minutes: 106,
    language: 'da',
    country: 'DK',
    genres: ['Crime'],
    about: 'He asks no questions and takes exact change.',
  },
  {
    key: 'madame-vire',
    title: "Madame Vire's Clocks",
    original: 'Les Horloges de Madame Vire',
    year: 2009,
    minutes: 92,
    language: 'fr',
    country: 'FR',
    genres: ['Comedy', 'Romance'],
    about: 'Forty clocks, and she is late for every one of them.',
  },
  {
    key: 'paper-lighthouse',
    title: 'The Paper Lighthouse',
    original: 'El Faro de Papel',
    year: 2017,
    minutes: 103,
    language: 'es',
    country: 'ES',
    genres: ['Drama'],
    about: 'He folds a light for every ship that does not come.',
  },
  {
    key: 'brennau',
    title: 'The Clockwork of Brennau',
    original: 'Das Uhrwerk von Brennau',
    year: 2010,
    minutes: 125,
    language: 'de',
    country: 'DE',
    genres: ['Mystery', 'History'],
    about: 'The town runs to the second. On Sunday a second is missing.',
  },
  {
    key: 'small-hours',
    title: 'Small Hours, Large Hats',
    year: 2024,
    minutes: 108,
    genres: ['Comedy'],
    about: 'A milliner opens at midnight, and the customers are taller than expected.',
  },
  {
    key: 'lantern-smugglers',
    title: 'The Lantern Smugglers',
    year: 2003,
    minutes: 124,
    genres: ['Adventure'],
    about: 'In a town where the dark is taxed, light comes in by boat.',
  },
  {
    key: 'marmalade-offensive',
    title: 'The Marmalade Offensive',
    year: 2006,
    minutes: 108,
    genres: ['War', 'Comedy'],
    about: 'Two villages, one orange tree, no winners.',
  },
  {
    key: 'tram-5',
    title: 'The Ballad of Tram 5',
    year: 2014,
    minutes: 95,
    genres: ['Music', 'Drama'],
    about: 'The line is closing. The driver writes it a song with nine stops.',
  },
  {
    key: 'nobody-told-the-mountain',
    title: 'Nobody Told the Mountain',
    year: 2022,
    minutes: 121,
    genres: ['Adventure', 'Drama'],
    about: 'The map says pass. The mountain has not read it.',
  },
  {
    key: 'thirteen-chairs',
    title: 'Thirteen Chairs Too Many',
    year: 2001,
    minutes: 90,
    genres: ['Comedy'],
    about: 'A wedding, a seating plan, and a family that multiplies.',
  },
  {
    key: 'cloud-inspector',
    title: 'The Cloud Inspector',
    year: 2015,
    minutes: 104,
    genres: ['Fantasy', 'Comedy'],
    about: 'Every cloud needs a permit. This one has a forged one.',
  },
  {
    key: 'underwater-piano',
    title: 'The Underwater Piano',
    year: 2020,
    minutes: 95,
    genres: ['Music', 'Mystery'],
    about: 'It was lost with the ship. It has been tuned since.',
  },
  {
    key: 'good-evening-machine',
    title: 'Good Evening, Machine',
    year: 2023,
    minutes: 116,
    genres: ['Science Fiction', 'Drama'],
    about: 'A night porter and a lift that would like to see the ground floor.',
  },
  {
    key: 'cartwheel-season',
    title: 'Cartwheel Season',
    year: 2008,
    minutes: 89,
    genres: ['Family'],
    about: 'A travelling circus is stuck in a town with no sense of humour.',
  },
  {
    key: 'dust-never-lands',
    title: 'Dust Never Lands',
    year: 1998,
    minutes: 129,
    genres: ['Western'],
    about: 'The sheriff counts three strangers and four horses.',
  },
  {
    key: 'second-best-detective',
    title: 'The Second Best Detective',
    year: 2004,
    minutes: 102,
    genres: ['Crime', 'Comedy'],
    about: 'The best one is on holiday.',
  },
  {
    key: 'second-best-detective-2',
    title: 'The Second Best Detective Returns',
    year: 2009,
    minutes: 106,
    genres: ['Crime', 'Comedy'],
    about: 'The best one is back, and is the suspect.',
  },
  {
    key: '2041-long-weekend',
    title: '2041: The Long Weekend',
    year: 2019,
    minutes: 109,
    genres: ['Science Fiction'],
    about: 'Monday has been postponed until further notice.',
  },
]
export const SHOWS = [
  {
    key: 'tidewater-office',
    title: 'The Tidewater Office',
    minutes: 44,
    genres: ['Drama', 'Comedy'],
    network: 'Meridian Six',
    seasons: [10, 10, 10],
    first: [-756, -392, -21],
    every: 7,
    status: 'Running',
    unknown_after: [3, 8],
    about:
      'The tide table office is the only department still open, and the sea has started filing complaints.',
  },
  {
    key: 'kettle-and-co',
    title: 'Kettle & Co.',
    minutes: 28,
    genres: ['Comedy'],
    network: 'Meridian Six',
    seasons: [8, 8, 8],
    first: ['2009-09-14', '2010-09-13', '2011-09-12'],
    every: 7,
    status: 'Ended',
    aliases: [['DE', 'Teekessel und Partner']],
    about: 'A small firm repairs kettles in a town that has quietly switched to coffee.',
  },
  {
    key: 'late-with-odalys',
    title: 'Late with Odalys Finch',
    minutes: 42,
    genres: ['Talk Show'],
    network: 'Meridian Six',
    type: 'Talk Show',
    daily: [45, 10],
    status: 'Running',
    time: '23:35',
    about: 'Interviews with people who would rather have stayed in, five nights a week.',
  },
  {
    key: 'paper-comets',
    title: 'Paper Comets',
    original: '紙の彗星',
    romaji: 'Kami no Suisei',
    minutes: 24,
    language: 'ja',
    country: 'JP',
    genres: ['Anime', 'Science-Fiction'],
    type: 'Animation',
    network: 'Tokai Eight',
    anime: true,
    tmdb: 'one-season',
    seasons: [12, 12],
    first: [-430, -160],
    every: 7,
    status: 'To Be Determined',
    time: '23:00',
    aliases: [['US', 'Paper Comets: Second Fold', 2]],
    about: 'Pilots fold their own aircraft each morning and unfold them each night. One will not unfold.',
  },
  {
    key: 'glass-parish-2008',
    title: 'The Glass Parish',
    minutes: 58,
    genres: ['Drama', 'Mystery'],
    network: 'Northern Four',
    country: 'GB',
    seasons: [6, 6],
    first: ['2008-10-02', '2010-01-07'],
    every: 7,
    status: 'Ended',
    about: 'A vicar arrives in a village where every window faces inwards.',
  },
  {
    key: 'glass-parish-2021',
    title: 'The Glass Parish',
    minutes: 51,
    genres: ['Drama', 'Mystery'],
    network: 'Meridian Six',
    seasons: [8, 8],
    first: ['2021-03-04', -212],
    every: 7,
    status: 'Running',
    scene_year: 2021,
    about: 'The American version. There are more windows, and more people behind them.',
  },
  {
    key: 'halvorsens-hage',
    title: 'Halvorsens hage',
    english: "Halvorsen's Garden",
    minutes: 46,
    language: 'no',
    country: 'NO',
    genres: ['Crime'],
    network: 'Kanal Fjord',
    seasons: [6],
    first: ['2023-01-08'],
    every: 7,
    status: 'Ended',
    about: "A gardener keeps finding other people's secrets at spade depth.",
  },
  {
    key: 'sable-junction',
    title: 'Sable Junction',
    minutes: 55,
    genres: ['Western', 'Drama'],
    network: 'Meridian Six',
    seasons: [10, 10, 10, 10],
    first: ['2022-04-03', '2023-04-02', -640, 150],
    every: 7,
    status: 'Running',
    about: 'The railway forgot the town. The town did not forget the railway.',
  },
  {
    key: 'eleven-doors-down',
    title: 'Eleven Doors Down',
    minutes: 61,
    genres: ['Thriller'],
    network: 'Northern Four',
    country: 'GB',
    seasons: [6],
    first: ['2019-11-03'],
    every: 7,
    status: 'Ended',
    about: 'Number eleven has a new neighbour, and number twelve does not remember building a wall.',
  },
  {
    key: 'moth-department',
    title: 'The Moth Department',
    minutes: 49,
    genres: ['Science-Fiction', 'Crime'],
    web: 'Fernway+',
    seasons: [8, 8],
    first: [-368, -3],
    every: 0,
    status: 'Running',
    about: 'A night-shift police unit handles the cases that only come out when the lights are on.',
  },
  {
    key: 'beekeepers-route-9',
    title: 'Beekeepers of Route 9',
    minutes: 43,
    genres: ['Nature'],
    type: 'Documentary',
    network: 'Longfield',
    seasons: [8],
    first: ['2024-05-06'],
    every: 7,
    specials: ['2024-07-15', '2024-12-20'],
    status: 'Running',
    about: 'One road, eleven hives, and a dispute about whose clover it is.',
  },
  {
    key: 'quillfeather',
    title: 'Quillfeather',
    minutes: 11,
    genres: ['Children', 'Comedy'],
    type: 'Animation',
    network: 'Longfield',
    seasons: [20, 20],
    first: ['2022-02-07', '2023-02-06'],
    every: 3,
    status: 'Ended',
    pairs: true,
    about: 'A porcupine opens a stationery shop. Nothing stays unpunctured.',
  },
  {
    key: 'casa-del-reloj',
    title: 'La Casa del Reloj',
    english: 'The Clock House',
    minutes: 52,
    language: 'es',
    country: 'ES',
    genres: ['Drama', 'Mystery'],
    network: 'Canal Norte',
    seasons: [10, 10],
    first: ['2020-10-01', '2022-01-13'],
    every: 7,
    status: 'Ended',
    aliases: [['US', 'The Clock House']],
    about: 'Each room keeps its own time. The family only meets in the hall.',
  },
  {
    key: 'orbital-janitors',
    title: 'Orbital Janitors',
    minutes: 22,
    genres: ['Comedy', 'Science-Fiction'],
    network: 'Meridian Six',
    seasons: [11],
    first: ['2025-01-09'],
    every: 7,
    status: 'Ended',
    tmdb: 'no-pilot',
    about: 'Somebody has to mop the space station, and gravity is not helping.',
  },
  {
    key: 'nowhere-street',
    title: 'North of Nowhere Street',
    minutes: 47,
    genres: ['Drama'],
    network: 'Northern Four',
    country: 'GB',
    seasons: [8, 0],
    first: ['2025-02-02', null],
    every: 7,
    status: 'To Be Determined',
    about: 'A postwoman discovers that her round has one more street than the map.',
  },
  {
    key: 'winter-timetable',
    title: 'The Winter Timetable',
    minutes: 47,
    genres: ['Drama'],
    network: 'Meridian Six',
    seasons: [8, 16, 8],
    first: ['2022-01-11', '2023-01-10', '2024-04-02'],
    every: 7,
    pause: [2, 8, 90],
    status: 'Ended',
    tmdb: 'halves',
    about: 'Every train is on time, and nobody can say whose time it is.',
  },
  {
    key: 'marrow-contest',
    title: 'The Great Marrow Contest',
    minutes: 58,
    genres: ['Food'],
    type: 'Reality',
    network: 'Northern Four',
    country: 'GB',
    seasons: [6, 6, 6],
    first: ['2022-08-02', '2023-08-01', '2024-08-06'],
    every: 7,
    status: 'Ended',
    tmdb: 'by-year',
    about: 'Twelve gardeners, one village hall, and a tape measure that takes sides.',
  },
  {
    key: 'captain-umbrella',
    title: 'Captain Umbrella',
    original: '傘船長',
    romaji: 'Kasa Sencho',
    minutes: 24,
    language: 'ja',
    country: 'JP',
    genres: ['Anime', 'Adventure'],
    type: 'Animation',
    network: 'Tokai Eight',
    anime: true,
    tmdb: 'arcs',
    seasons: [13, 13, 12],
    first: ['2021-04-03', '2021-10-02', '2022-07-02'],
    every: 7,
    status: 'Ended',
    time: '18:00',
    about: 'The sea is full of rain, and he has the only umbrella.',
  },
]
export const PEOPLE = [
  { key: 'rowan', name: 'Rowan Hale', username: 'rowanhale', owner: true },
  { key: 'imke', name: 'Imke Osei', username: 'imke.osei' },
  { key: 'teodor', name: 'Teodor Vance', username: 'teodorv' },
  { key: 'sunniva', name: 'Sunniva Pell', username: 'sunnivapell' },
  { key: 'mirele', name: 'Mirele Dask', username: 'mireledask' },
]
export const FIRST =
  'Odalys Petra Milo Anselm Brisa Corin Dagny Elio Fenna Gideon Hester Ilse Jorun Kasimir Liesl Marek Nadia Orla Pascoe Quill Runa Silas Tamsin Ulric Vesna Wilf'
    .trim()
    .split(/\s+/)
    .filter(Boolean)
export const LAST =
  'Finch Vandervoort Achterberg Marsh Oduya Pellegrin Quist Ravn Sorley Thackeray Umber Vossberg Wexcombe Yarrow Zelle Abernethy Birch Cardew Dunmore Eskola'
    .trim()
    .split(/\s+/)
    .filter(Boolean)
export const ADJECTIVE =
  'Borrowed Second Crooked Patient Hollow Salted Paper Missing Upside-Down Reluctant Copper Late Quiet Folded Unposted Counterfeit Distant Ninth Wooden Forgotten'
    .trim()
    .split(/\s+/)
    .filter(Boolean)
export const NOUN =
  'Ladder Lantern Umbrella Ledger Staircase Kettle Weather Orchard Signal Teaspoon Ferry Alibi Piano Harvest Keyhole Anchor Postcard Chimney Compass Inheritance'
    .trim()
    .split(/\s+/)
    .filter(Boolean)
export const COUNTRIES = {
  US: ['United States', 'America/New_York'],
  GB: ['United Kingdom', 'Europe/London'],
  DK: ['Denmark', 'Europe/Copenhagen'],
  FR: ['France', 'Europe/Paris'],
  JP: ['Japan', 'Asia/Tokyo'],
  DE: ['Germany', 'Europe/Berlin'],
  SE: ['Sweden', 'Europe/Stockholm'],
  IL: ['Israel', 'Asia/Jerusalem'],
  CN: ['China', 'Asia/Shanghai'],
  NO: ['Norway', 'Europe/Oslo'],
  ES: ['Spain', 'Europe/Madrid'],
}
export const LANGUAGES = {
  en: 'English',
  da: 'Danish',
  fr: 'French',
  ja: 'Japanese',
  de: 'German',
  sv: 'Swedish',
  no: 'Norwegian',
  es: 'Spanish',
  he: 'Hebrew',
  zh: 'Chinese',
}
export class Unit {
  declare title
  declare season
  declare episode
  declare name
  declare airs
  declare day
  declare absolute
  declare special
  declare tmdb
  declare ident

  // One film or one episode.
  constructor(
    title,
    season = null,
    episode = null,
    name = '',
    airs = null,
    day = '',
    absolute = null,
    special = false,
    tmdb = null,
    ident = 0,
  ) {
    ;[this.title, this.season, this.episode, this.name] = [title, season, episode, name]
    ;[this.airs, this.day, this.absolute, this.special] = [airs, day, absolute, special]
    this.tmdb = tmdb != null ? tmdb : [season, episode]
    this.ident = ident
  }
  get minutes() {
    return this.title.minutes
  }
  get key() {
    if (this.season == null) {
      return this.title.key
    }
    return `${this.title.key}/${present(this.special) ? `s${String(this.tmdb[0]).padStart(2, '0')}e${String(this.tmdb[1]).padStart(2, '0')}` : `s${String(this.season).padStart(2, '0')}e${String(this.episode).padStart(2, '0')}`}`
  }
}
export class Title {
  declare key: string
  declare title: string
  declare number
  declare tmdb_id
  declare tvdb_id
  declare tvmaze_id
  declare imdb_id: string
  declare cast
  declare rating
  declare popular
  declare votes

  kind = 'film'
  original = null
  english = null
  romaji = null
  abroad = null
  language = 'en'
  country = 'US'
  aliases = []
  constructor(number, data) {
    this.kind = this instanceof Show ? 'show' : 'film'
    this.number = number
    for (const [k, v] of Object.entries(data)) {
      this[k] = v
    }
    this.original = this.original || this.title
    const base = (this.kind === 'film' ? 9000000 : 9500000) + number
    ;[this.tmdb_id, this.tvdb_id, this.tvmaze_id] = [base, 8900000 + number, 900000 + number]
    this.imdb_id = `tt${(this.kind === 'film' ? 99000000 : 99500000) + number}`
    const luck = new Random(this.key)
    this.cast = zip(luck.sample(FIRST, 6), luck.sample(LAST, 6)).map(([a, b]) => `${a} ${b}`)
    this.rating = roundTo(luck.uniform(5.4, 8.9), 1)
    this.popular = roundTo(luck.uniform(3, 90), 3)
    this.votes = data.known ?? integer(this.popular * 40)
    if (contains(data, 'known')) {
      this.popular = roundTo(this.votes / 40, 3)
    }
  }
  names() {
    // Every name it goes by, without repeats.
    const out = [...[this.title, this.original, this.english, this.romaji], ...this.aliases.map((a) => a[1])]
    return [...new Set(out.filter((n) => present(n)))]
  }
}
export class Film extends Title {
  declare cinema
  declare home
  declare year
  declare units: any[]

  constructor(number, data, birth) {
    super(number, data)
    if (contains(data, 'cinema')) {
      ;[this.cinema, this.home] = [birth + data.cinema * DAY, birth + data.home * DAY]
      this.year = localTime(this.cinema, 'UTC').year
    } else {
      const luck = new Random(this.key + 'dates')
      this.cinema = _day(
        `${this.year}-${String(luck.randint(1, 8)).padStart(2, '0')}-${String(luck.randint(1, 28)).padStart(2, '0')}`,
      )
      this.home = this.cinema + luck.randint(45, 110) * DAY
    }
    this.units = [
      new Unit(
        this,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        this.tmdb_id,
      ),
    ]
  }
}
export class Show extends Title {
  declare seasons: number[]
  declare first: number[]
  declare every: number
  declare status: string
  declare tmdb_style
  declare zone
  declare units: any[]
  declare premiered
  declare year
  declare ended

  kind = 'show'
  daily = null
  web = null
  network = null
  scene_year = null
  unknown_after = null
  tmdb = null
  pause = null
  type = 'Scripted'
  time = '21:00'
  specials = []
  pairs = false
  anime = false
  numbered = false
  called = []
  constructor(number, data, birth) {
    const how = take(data, 'tmdb')
    super(number, data)
    Object.assign(this, data)
    this.tmdb_style = how
    this.zone = COUNTRIES[this.country][1]
    this.units = []
    const [names, own] = [_episode_names(this.key), this.called[Symbol.iterator]()]
    if (present(this.daily)) {
      this._daily(birth)
    } else {
      let absolute = 0
      for (const [s, [count, start]] of enumerate(zip(this.seasons, this.first), 1)) {
        for (const e of range(1, count + 1)) {
          absolute += 1
          const rest = this.pause && s === this.pause[0] && e > this.pause[1] ? this.pause[2] : 0
          let at = this._airs(start, (e - 1) * this.every + rest, birth)
          if (this.unknown_after && compare([s, e], this.unknown_after) > 0) {
            at = null
          }
          let tm = [s, e]
          if (how === 'one-season') {
            tm = [1, absolute]
          } else if (how === 'no-pilot') {
            tm = e === 1 ? [0, 1] : [1, e - 1]
          } else if (how === 'halves') {
            const [ps, pe] = this.pause.slice(0, 2)
            tm = s < ps || (s === ps && e <= pe) ? [s, e] : [s + 1, s === ps ? e - pe : e]
          } else if (how === 'by-year') {
            tm = [integer(this.day(at).slice(0, 4)), e]
          } else if (how === 'arcs') {
            tm = absolute <= 20 ? [1, absolute] : [2, absolute - 20]
          }
          this._add(
            s,
            e,
            (own.next().value ?? null) ||
              (present(this.numbered) ? `Episode ${e}` : (names.next().value ?? null)),
            at,
            absolute,
            tm,
          )
        }
      }
      for (const [n, start] of enumerate(this.specials, 1)) {
        this._add(
          1,
          null,
          'Special: ' + (names.next().value ?? null),
          this._airs(start, 0, birth),
          null,
          [0, n],
          true,
        )
      }
    }
    const first = Math.min(...this.units.filter((u) => present(u.airs)).map((u) => u.airs))
    this.premiered = this.day(first)
    this.year = integer(this.premiered.slice(0, 4))
    const last = Math.max(...this.units.filter((u) => present(u.airs)).map((u) => u.airs))
    this.ended = this.status === 'Ended' ? this.day(last) : null
  }
  _add(season, episode, name, at, absolute, tmdb, special = false) {
    const ident = 9000000 + this.number * 1000 + this.units.length
    this.units.push(
      new Unit(
        this,
        season,
        episode,
        name,
        at,
        present(at) ? this.day(at) : '',
        absolute,
        special,
        tmdb,
        ident,
      ),
    )
  }
  _airs(start, after, birth) {
    if (typeof start === 'string') {
      const [h, m] = this.time.split(':').map((v) => integer(v))
      const d = addDays(start, after)
      return airtime(d, h, m, this.zone)
    }
    return Math.floor(birth / 60) * 60 + 900 + (start + after) * DAY
  }
  _daily(birth) {
    const [back, ahead] = this.daily
    const today = localTime(birth, this.zone).day
    const [luck, count] = [new Random(this.key), {}]
    for (const i of range(-back, ahead)) {
      const d = addDays(today, i)
      if (weekday(d) < 5) {
        count[Number(d.slice(0, 4))] = (count[Number(d.slice(0, 4))] ?? 0) + 1
        const running = this.units.length + 1
        const guests = `${luck.choice(FIRST)} ${luck.choice(LAST)}, ${luck.choice(FIRST)} ${luck.choice(LAST)}`
        this._add(
          Number(d.slice(0, 4)),
          count[Number(d.slice(0, 4))],
          guests,
          this._airs(d, 0, birth),
          running,
          [1, running],
        )
      }
    }
  }
  day(at) {
    // The date on the wall where it is shown.
    return localTime(at, this.zone).day
  }
  season_numbers() {
    return [
      ...new Set([
        ...new Set(this.units.map((u) => u.season)),
        ...new Set(enumerate(this.seasons ?? [], 1).map(([i]) => i)),
      ]),
    ].sort(compare)
  }
}
export function _day(text) {
  return Date.parse(text) / 1000
}
export function* _episode_names(key) {
  const luck = new Random(key + 'episodes')
  const pairs = ADJECTIVE.flatMap((a) => NOUN.map((n) => [a, n]))
  luck.shuffle(pairs)
  yield 'Pilot'
  for (const [a, n] of pairs) {
    yield `The ${a} ${n}`
  }
}
export function plain(text) {
  // For comparing names: small letters and digits only, accents dropped.
  text = translate(text.toLowerCase().replaceAll('&', ' and '), FOLD)
  return text.replace(/[^\p{L}\p{N}_]+/gu, ' ').trim()
}
export const FOLD = {
  ø: 'o',
  ö: 'o',
  å: 'a',
  ä: 'a',
  ü: 'u',
  é: 'e',
  è: 'e',
  ñ: 'n',
  æ: 'ae',
  ß: 'ss',
  "'": null,
  '’': null,
}
export class Catalogue {
  declare films
  declare shows
  declare titles: any[]
  declare namesakes: any[]
  declare known: any[]
  declare by_key
  declare units

  constructor(birth) {
    this.films = enumerate(FILMS, 1).map(([i, d]) => new Film(i, { ...d }, birth))
    this.shows = enumerate(SHOWS, 1).map(([i, d]) => new Show(i, { ...d }, birth))
    this.titles = [...this.films, ...this.shows]
    this.namesakes = [
      ...enumerate(namesakes.FILMS, 501).map(([i, d]) => new Film(i, { ...d }, birth)),
      ...enumerate(namesakes.SHOWS, 501).map(([i, d]) => new Show(i, { ...d }, birth)),
    ]
    this.known = [...this.titles, ...this.namesakes]
    this.by_key = Object.fromEntries(this.known.map((t) => [t.key, t]))
    this.units = Object.fromEntries(this.known.flatMap((t) => t.units.map((u) => [u.key, u])))
  }
  title(key) {
    return this.by_key[key] ?? null
  }
  unit(key) {
    // "lighthouse-accountant" or "tidewater-office/s03e04".
    return present(key) ? (this.units[key.toLowerCase()] ?? null) : null
  }
  search(words, kind = null) {
    // Best first. A name that contains every word matches; so does one with a typo or two.
    const [want, found] = [plain(words), []]
    for (const t of this.known) {
      if (kind && t.kind !== kind) {
        continue
      }
      let best = 0.0
      for (const n of [
        ...t.names(),
        ...Array.from({ length: Number(present(t.abroad)) }, () => [t.abroad]).flat(),
      ].map((v) => plain(v))) {
        if (n === want) {
          var score = 1.0
        } else if (
          want &&
          want
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((w) => contains(n.trim().split(/\s+/).filter(Boolean), w) || n.startsWith(want))
            .every(Boolean)
        ) {
          score = 0.9 - 0.01 * Math.abs(n.length - want.length)
        } else {
          score = similarity(want, n) * 0.8
        }
        best = Math.max(best, score)
      }
      if (best >= 0.62) {
        found.push([best, t])
      }
    }
    return [...found].sort(by((x) => [-x[0], -x[1].popular], false))
  }
}
