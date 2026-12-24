-- A database as arrtery made it at commit fb21699 (milestone 1). See make.py beside this file.
-- Its owner is rowan, with the password: correct horse battery
-- Its key for a script: arrtery-1-LrdL3D98YVUf8Ke3pmnNAaPMpaVnX89rVcOUJ0bM7GY
BEGIN TRANSACTION;
CREATE TABLE alias(
        id INTEGER PRIMARY KEY,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        name TEXT NOT NULL,
        season INTEGER,
        country TEXT NOT NULL DEFAULT '',
        words TEXT NOT NULL
    ) STRICT;
INSERT INTO "alias" VALUES(1,2,'tmdb','Kürbis und Blech',NULL,'DE','kurbis und blech'); -- check: invented
CREATE TABLE api_key(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        mark BLOB NOT NULL,
        made INTEGER NOT NULL,
        used INTEGER
    ) STRICT;
INSERT INTO "api_key" VALUES(1,'Doorbell',X'24FAA8124E5FA8D9809438A0C3EAEF24BB77D2AEA2F978F7752A69D7F3185806',1798121214,NULL); -- check: invented
CREATE TABLE aside(root TEXT NOT NULL, path TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (root, path)) STRICT, WITHOUT ROWID;
CREATE TABLE asking(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        times INTEGER NOT NULL,
        version TEXT NOT NULL
    ) STRICT;
CREATE TABLE caption(root TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY (root, path)) STRICT, WITHOUT ROWID;
CREATE TABLE connection(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        part TEXT NOT NULL,
        name TEXT NOT NULL,
        settings TEXT NOT NULL,
        place INTEGER NOT NULL,
        cause TEXT NOT NULL DEFAULT '',
        said TEXT NOT NULL DEFAULT '',
        until INTEGER NOT NULL DEFAULT 0,
        since INTEGER NOT NULL,
        seen INTEGER NOT NULL DEFAULT 0,
        hints TEXT NOT NULL DEFAULT '[]'
    ) STRICT;
INSERT INTO "connection" VALUES(1,'tmdb','TMDB','{}',1,'','',0,1798121214,1798121214,'[]'); -- check: invented
INSERT INTO "connection" VALUES(2,'tvmaze','TVmaze','{}',2,'','',0,1798121214,1798121214,'[]'); -- check: invented
INSERT INTO "connection" VALUES(3,'newznab','127.0.0.1:59036','{"address":"@WORLD@/newznab","key":"pretend-newznab-key"}',3,'','',0,1798121214,1798121214,'[]'); -- check: invented
INSERT INTO "connection" VALUES(4,'sabnzbd','SABnzbd','{"address":"@WORLD@/sabnzbd","key":"pretend-sabnzbd-key"}',4,'','',0,1798121214,1798121214,'[]'); -- check: invented
INSERT INTO "connection" VALUES(5,'plex','Plex','{"address":"@WORLD@/plex","token":"pretend-plex-token"}',5,'','',0,1798121214,1798121214,'[]'); -- check: invented
CREATE TABLE counter(name TEXT PRIMARY KEY, last INTEGER NOT NULL) STRICT, WITHOUT ROWID;
CREATE TABLE facts(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        name TEXT NOT NULL,
        year INTEGER,
        words TEXT NOT NULL,                    -- the name as it is looked for: core.plain_words
        sorted TEXT NOT NULL,                   -- and as it is put in order
        about TEXT NOT NULL DEFAULT '',
        poster TEXT NOT NULL DEFAULT '',        -- where the picture is
        language TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT '',
        minutes INTEGER NOT NULL DEFAULT 0,
        out TEXT NOT NULL DEFAULT '',           -- of a film
        ended INTEGER NOT NULL DEFAULT 0,
        namesake INTEGER NOT NULL DEFAULT 0,    -- the catalogue has another one of this name
        fetched INTEGER NOT NULL DEFAULT 0,     -- when it said all this. 0: it was not asked yet
        due INTEGER NOT NULL DEFAULT 0,         -- when to ask again
        PRIMARY KEY (title, catalogue)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "facts" VALUES(1,'','Copperwing',2025,'copperwing','copperwing','','','','',0,'',0,0,1798121216,0); -- check: invented
INSERT INTO "facts" VALUES(1,'tmdb','Copperwing',2025,'copperwing','copperwing','A clockmaker''s apprentice repairs a bird that was never alive, and it asks for wages.','https://image.tmdb.org/t/p/w500/copperwing.jpg','en','US',118,'2025-11-22',0,0,1798121216,1803005498); -- check: invented
INSERT INTO "facts" VALUES(2,'','Marrow & Tin',2023,'marrow and tin','marrow and tin','','','','',0,'',0,0,1798121216,0); -- check: invented
INSERT INTO "facts" VALUES(2,'tmdb','Marrow & Tin',2023,'marrow and tin','marrow and tin','Two rival greengrocers enter the same village brass band.','https://image.tmdb.org/t/p/w500/marrow-and-tin.jpg','en','US',97,'2023-09-16',0,0,1798121216,1802923455); -- check: invented
INSERT INTO "facts" VALUES(3,'','Sable Junction',2022,'sable junction','sable junction','','','','',0,'',0,0,1798121216,0); -- check: invented
INSERT INTO "facts" VALUES(3,'tvmaze','Sable Junction',2022,'sable junction','sable junction','The railway forgot the town. The town did not forget the railway.','https://static.tvmaze.com/uploads/images/original_untouched/8/sable-junction.jpg','en','US',55,'',0,0,1798121216,1798761037); -- check: invented
CREATE TABLE file(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        root TEXT NOT NULL,
        path TEXT NOT NULL,                     -- as the disk spells it
        bytes INTEGER NOT NULL,
        look TEXT,
        length_ms INTEGER NOT NULL DEFAULT 0,
        credits_ms INTEGER NOT NULL DEFAULT 0,
        post TEXT NOT NULL DEFAULT '',
        crew TEXT NOT NULL DEFAULT '',          -- who made it
        repack INTEGER NOT NULL DEFAULT 0,
        brought_by INTEGER,                     -- an order. It stays when the order is forgotten
        added INTEGER NOT NULL,
        absent_since INTEGER,                   -- it was not seen the last time, and since then
        absent_looks INTEGER NOT NULL DEFAULT 0,
        UNIQUE (root, path)
    ) STRICT;
INSERT INTO "file" VALUES(1,1,'films','Copperwing (2025)/Copperwing (2025) 1080p.mkv',200000,'1080p',0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(2,2,'films','Marrow & Tin (2023)/Marrow & Tin (2023) 1080p.mkv',200000,'1080p',0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(3,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E01 - Pilot.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(4,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E02 - The Patient Harvest.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(5,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E03 - The Counterfeit Staircase.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(6,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E04 - The Counterfeit Keyhole.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(7,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E05 - The Upside-Down Orchard.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(8,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E06 - The Copper Kettle.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(9,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E07 - The Reluctant Alibi.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(10,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E08 - The Folded Piano.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(11,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E09 - The Salted Postcard.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(12,3,'tv','Sable Junction (2022)/Season 01/Sable Junction - S01E10 - The Upside-Down Postcard.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(13,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E01 - The Salted Piano.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(14,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E02 - The Wooden Weather.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(15,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E03 - The Second Inheritance.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(16,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E04 - The Patient Staircase.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(17,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E05 - The Second Signal.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(18,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E06 - The Distant Staircase.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(19,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E07 - The Reluctant Anchor.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(20,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E08 - The Late Weather.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(21,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E09 - The Forgotten Signal.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(22,3,'tv','Sable Junction (2022)/Season 02/Sable Junction - S02E10 - The Hollow Anchor.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(23,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E01 - The Distant Harvest.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(24,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E02 - The Upside-Down Inheritance.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(25,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E03 - The Forgotten Lantern.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(26,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E04 - The Hollow Ferry.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(27,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E05 - The Patient Anchor.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(28,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E06 - The Patient Postcard.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(29,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E07 - The Forgotten Ledger.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(30,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E08 - The Late Orchard.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(31,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E09 - The Reluctant Ladder.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
INSERT INTO "file" VALUES(32,3,'tv','Sable Junction (2022)/Season 03/Sable Junction - S03E10 - The Salted Kettle.mkv',200000,NULL,0,0,'','',0,NULL,1798121216,NULL,0); -- check: invented
CREATE TABLE file_unit(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,                    -- the first, the second
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (file, at)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "file_unit" VALUES(1,0,1); -- check: invented
INSERT INTO "file_unit" VALUES(2,0,2); -- check: invented
INSERT INTO "file_unit" VALUES(3,0,3); -- check: invented
INSERT INTO "file_unit" VALUES(4,0,4); -- check: invented
INSERT INTO "file_unit" VALUES(5,0,5); -- check: invented
INSERT INTO "file_unit" VALUES(6,0,6); -- check: invented
INSERT INTO "file_unit" VALUES(7,0,7); -- check: invented
INSERT INTO "file_unit" VALUES(8,0,8); -- check: invented
INSERT INTO "file_unit" VALUES(9,0,9); -- check: invented
INSERT INTO "file_unit" VALUES(10,0,10); -- check: invented
INSERT INTO "file_unit" VALUES(11,0,11); -- check: invented
INSERT INTO "file_unit" VALUES(12,0,12); -- check: invented
INSERT INTO "file_unit" VALUES(13,0,13); -- check: invented
INSERT INTO "file_unit" VALUES(14,0,14); -- check: invented
INSERT INTO "file_unit" VALUES(15,0,15); -- check: invented
INSERT INTO "file_unit" VALUES(16,0,16); -- check: invented
INSERT INTO "file_unit" VALUES(17,0,17); -- check: invented
INSERT INTO "file_unit" VALUES(18,0,18); -- check: invented
INSERT INTO "file_unit" VALUES(19,0,19); -- check: invented
INSERT INTO "file_unit" VALUES(20,0,20); -- check: invented
INSERT INTO "file_unit" VALUES(21,0,21); -- check: invented
INSERT INTO "file_unit" VALUES(22,0,22); -- check: invented
INSERT INTO "file_unit" VALUES(23,0,23); -- check: invented
INSERT INTO "file_unit" VALUES(24,0,24); -- check: invented
INSERT INTO "file_unit" VALUES(25,0,25); -- check: invented
INSERT INTO "file_unit" VALUES(26,0,26); -- check: invented
INSERT INTO "file_unit" VALUES(27,0,27); -- check: invented
INSERT INTO "file_unit" VALUES(28,0,28); -- check: invented
INSERT INTO "file_unit" VALUES(29,0,29); -- check: invented
INSERT INTO "file_unit" VALUES(30,0,30); -- check: invented
INSERT INTO "file_unit" VALUES(31,0,31); -- check: invented
INSERT INTO "file_unit" VALUES(32,0,32); -- check: invented
CREATE TABLE filing(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        orders INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        parcel TEXT NOT NULL,
        to_root TEXT NOT NULL,
        to_path TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        rest TEXT NOT NULL                      -- see FilingDoc
    ) STRICT;
CREATE TABLE hunt(
        unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE,
        looked INTEGER NOT NULL,
        tries INTEGER NOT NULL,
        found INTEGER NOT NULL,
        asks INTEGER NOT NULL
    ) STRICT;
CREATE TABLE ident(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        key TEXT NOT NULL,                      -- 'tmdb', 'tvmaze', 'tvdb', 'imdb'
        value TEXT NOT NULL,
        PRIMARY KEY (title, catalogue, key, value)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "ident" VALUES(2,'tmdb','imdb','tt99000003'); -- check: invented
INSERT INTO "ident" VALUES(1,'tmdb','imdb','tt99000016'); -- check: invented
INSERT INTO "ident" VALUES(3,'','imdb','tt99500008'); -- check: invented
INSERT INTO "ident" VALUES(3,'tvmaze','imdb','tt99500008'); -- check: invented
INSERT INTO "ident" VALUES(2,'','tmdb','9000003'); -- check: invented
INSERT INTO "ident" VALUES(2,'tmdb','tmdb','9000003'); -- check: invented
INSERT INTO "ident" VALUES(1,'','tmdb','9000016'); -- check: invented
INSERT INTO "ident" VALUES(1,'tmdb','tmdb','9000016'); -- check: invented
INSERT INTO "ident" VALUES(3,'','tvdb','8900008'); -- check: invented
INSERT INTO "ident" VALUES(3,'tvmaze','tvdb','8900008'); -- check: invented
INSERT INTO "ident" VALUES(3,'','tvmaze','900008'); -- check: invented
INSERT INTO "ident" VALUES(3,'tvmaze','tvmaze','900008'); -- check: invented
CREATE TABLE later(                         -- a catalogue did not answer about this one
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        at INTEGER NOT NULL
    ) STRICT;
CREATE TABLE newcomer(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        root TEXT NOT NULL,
        folder TEXT NOT NULL,                   -- below the root. '': they lie at its top
        name TEXT NOT NULL,                     -- the title they seem to be, when a folder holds several
        found INTEGER NOT NULL,
        next INTEGER NOT NULL DEFAULT 0,        -- when to look it up. Later than now after a catalogue did not answer
        tries INTEGER NOT NULL DEFAULT 0,
        title INTEGER REFERENCES title(id) ON DELETE SET NULL,  -- known, and it is about the episodes
        asked INTEGER,                          -- since when only the owner can say what it is
        said TEXT NOT NULL DEFAULT '',          -- why
        guesses TEXT NOT NULL DEFAULT '[]',     -- what it could be, the likeliest first: see GuessDoc
        told TEXT NOT NULL DEFAULT '',          -- what the owner said it is: see GuessDoc
        left INTEGER,                           -- when the owner said to leave it alone
        UNIQUE (root, folder, name)
    ) STRICT;
INSERT INTO "newcomer" VALUES(3,'films','untitled folder','',1798121216,0,0,NULL,1798121216,'No film called “untitled folder” is known.','[]','',NULL); -- check: invented
CREATE TABLE newcomer_file(
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        newcomer INTEGER NOT NULL REFERENCES newcomer(id) ON DELETE CASCADE,
        PRIMARY KEY (root, path)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "newcomer_file" VALUES('films','untitled folder/final_v3_really.mkv',200000,3); -- check: invented
CREATE TABLE newcomer_gone(
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        newcomer INTEGER NOT NULL REFERENCES newcomer(id) ON DELETE CASCADE,
        since INTEGER NOT NULL,
        looks INTEGER NOT NULL,
        PRIMARY KEY (root, path)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE news(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        what TEXT NOT NULL,
        said TEXT NOT NULL,
        title INTEGER,                          -- it may be gone, and the news stays
        units TEXT NOT NULL DEFAULT '[]'
    ) STRICT;
INSERT INTO "news" VALUES(1,1798121216,'filed','arrtery went through your folders and knows 32 videos. One needs a word from you.',NULL,'[]'); -- check: invented
CREATE TABLE noted(
        id INTEGER PRIMARY KEY,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        grabber INTEGER,
        season INTEGER,
        crew TEXT NOT NULL,
        how TEXT NOT NULL,
        at INTEGER NOT NULL,
        prints TEXT NOT NULL,
        units TEXT NOT NULL,
        filled TEXT NOT NULL
    ) STRICT;
CREATE TABLE number(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        by TEXT NOT NULL CHECK (by IN ('aired', 'absolute', 'scene')),
        season INTEGER NOT NULL,
        episode INTEGER NOT NULL,
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (title, catalogue, by, season, episode)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "number" VALUES(3,'','aired',1,1,3); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,1,3); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,2,4); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,2,4); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,3,5); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,3,5); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,4,6); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,4,6); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,5,7); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,5,7); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,6,8); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,6,8); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,7,9); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,7,9); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,8,10); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,8,10); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,9,11); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,9,11); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,10,12); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,10,12); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,1,13); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,1,13); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,2,14); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,2,14); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,3,15); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,3,15); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,4,16); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,4,16); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,5,17); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,5,17); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,6,18); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,6,18); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,7,19); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,7,19); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,8,20); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,8,20); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,9,21); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,9,21); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,10,22); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,10,22); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,1,23); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,1,23); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,2,24); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,2,24); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,3,25); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,3,25); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,4,26); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,4,26); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,5,27); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,5,27); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,6,28); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,6,28); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,7,29); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,7,29); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,8,30); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,8,30); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,9,31); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,9,31); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',3,10,32); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',3,10,32); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,1,33); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,2,34); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,3,35); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,4,36); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,5,37); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,6,38); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,7,39); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,8,40); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,9,41); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',4,10,42); -- check: invented
CREATE TABLE orders(
        id INTEGER PRIMARY KEY,
        rev INTEGER NOT NULL,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        grabber INTEGER NOT NULL,
        source INTEGER NOT NULL,
        stage TEXT NOT NULL CHECK (stage IN ('asked', 'held', 'leaving', 'closed')),
        how TEXT NOT NULL DEFAULT '',           -- how it ended, once it is leaving or closed
        post TEXT NOT NULL,
        season INTEGER,
        crew TEXT NOT NULL,
        look TEXT,
        urgency TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        made INTEGER NOT NULL,
        ended INTEGER NOT NULL,
        rest TEXT NOT NULL                      -- all else, which nobody looks for: see OrderDoc
    ) STRICT;
CREATE TABLE owner(
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL,
        password TEXT NOT NULL,
        made INTEGER NOT NULL
    ) STRICT;
INSERT INTO "owner" VALUES(1,'rowan','$argon2id$v=19$m=1024,t=1,p=1$2uFNbmIzvYnYhg/DGpvcYg$tj5Bm4oIeMTdd6jWXo2BNF6t4Bpdami/hdu45dEzqGc',1798121214); -- check: invented
CREATE TABLE parcel(
        orders INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
        body BLOB NOT NULL,
        rest TEXT NOT NULL
    ) STRICT;
CREATE TABLE play(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        server INTEGER NOT NULL,
        stream TEXT NOT NULL,
        person TEXT NOT NULL,                   -- the server's own name for them
        person_name TEXT NOT NULL,
        unit INTEGER REFERENCES unit(id) ON DELETE SET NULL,
        showing TEXT NOT NULL,                  -- as the server put it: see ShowingDoc
        began INTEGER NOT NULL,
        seen INTEGER NOT NULL,
        is_on INTEGER NOT NULL,
        watched_ms INTEGER NOT NULL,
        at_ms INTEGER NOT NULL,
        reached_ms INTEGER NOT NULL,
        length_ms INTEGER NOT NULL,
        credits_ms INTEGER NOT NULL,
        paused INTEGER NOT NULL,
        video TEXT NOT NULL,
        sound TEXT NOT NULL,
        why TEXT NOT NULL,
        most_kbps INTEGER NOT NULL,
        player TEXT NOT NULL,
        address TEXT NOT NULL,
        away INTEGER NOT NULL,
        captions TEXT NOT NULL
    ) STRICT;
CREATE TABLE poster(
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        address TEXT NOT NULL,                  -- where it was fetched from
        file TEXT NOT NULL DEFAULT '',          -- its name in the posters folder. '': it could not be had
        kind TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL
    ) STRICT;
INSERT INTO "poster" VALUES(1,'tmdb','https://image.tmdb.org/t/p/w500/copperwing.jpg','1-ab79b26e.jpg','image/jpeg',1798121216); -- check: invented
INSERT INTO "poster" VALUES(2,'tmdb','https://image.tmdb.org/t/p/w500/marrow-and-tin.jpg','2-e6009ca7.jpg','image/jpeg',1798121216); -- check: invented
INSERT INTO "poster" VALUES(3,'tvmaze','https://static.tvmaze.com/uploads/images/original_untouched/8/sable-junction.jpg','3-9c870f0b.jpg','image/jpeg',1798121216); -- check: invented
CREATE TABLE requester(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        trusted INTEGER NOT NULL DEFAULT 0,
        owner INTEGER NOT NULL DEFAULT 0        -- the one who signs in. There is one
    ) STRICT;
INSERT INTO "requester" VALUES(1,'',1,1); -- check: invented
CREATE TABLE requester_key(
        connection INTEGER NOT NULL,
        key TEXT NOT NULL,                      -- what that connection calls them
        requester INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        PRIMARY KEY (connection, key)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE root(
        id TEXT PRIMARY KEY,                    -- 'films' or 'tv'
        path TEXT NOT NULL,
        mark TEXT NOT NULL DEFAULT '',          -- what is in the small file we left at its top. '': we never left one
        swept INTEGER NOT NULL DEFAULT 0,       -- when it was last gone through to the end
        away TEXT NOT NULL DEFAULT '',          -- why nothing there was believed the last time
        since INTEGER NOT NULL DEFAULT 0,       -- when that began, or ended
        free INTEGER,
        total INTEGER
    , known TEXT NOT NULL DEFAULT '', came INTEGER NOT NULL DEFAULT 0, blind TEXT NOT NULL DEFAULT '', odd INTEGER NOT NULL DEFAULT 0, sure TEXT NOT NULL DEFAULT '') STRICT, WITHOUT ROWID;
INSERT INTO "root" VALUES('films','@MEDIA@/films','e5eec1115a2647a71e077245',1798121216,'',0,NULL,NULL,'@MEDIA@/films',1798121216,'',0,''); -- check: invented
INSERT INTO "root" VALUES('tv','@MEDIA@/tv','7b417ce99dbadfe31e075b2a',1798121216,'',0,NULL,NULL,'@MEDIA@/tv',1798121216,'',0,''); -- check: invented
CREATE TABLE root_count(                    -- how many videos were in it, whatever they are
        root TEXT PRIMARY KEY,
        path TEXT NOT NULL,
        videos INTEGER NOT NULL,
        at INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID;
INSERT INTO "root_count" VALUES('films','@MEDIA@/films',3,1798121214); -- check: invented
INSERT INTO "root_count" VALUES('tv','@MEDIA@/tv',30,1798121214); -- check: invented
CREATE TABLE session(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mark BLOB NOT NULL,
        made INTEGER NOT NULL,
        seen INTEGER NOT NULL
    ) STRICT;
INSERT INTO "session" VALUES(1,X'F147432C339A4927F2D94794D7469CAC70830BFCC989CA36E1CB70931A4B72B3',1798121214,1798121214); -- check: invented
CREATE TABLE setting(name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO "setting" VALUES('advanced','{"avoid":[],"prefer":[],"most_mb_per_hour":null,"replace_by_itself":false,"sound":""}'); -- check: invented
INSERT INTO "setting" VALUES('known_browsers','XM9ubLrlhvUjI06HL59xuE27pJwlcyESgEuhtCtXfGk'); -- check: invented
INSERT INTO "setting" VALUES('languages','["en","nl"]'); -- check: invented
INSERT INTO "setting" VALUES('me','6e22c07faa'); -- check: invented
INSERT INTO "setting" VALUES('quality','{"shows":{"look":"720p","size":"small"},"films":{"look":"4K","size":"best"}}'); -- check: invented
INSERT INTO "setting" VALUES('recognition.done','1798121216'); -- check: invented
INSERT INTO "setting" VALUES('running',''); -- check: invented
INSERT INTO "setting" VALUES('setup','done'); -- check: invented
CREATE TABLE settled(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        units TEXT NOT NULL,                    -- []: it is nothing of this title
        at INTEGER NOT NULL,
        PRIMARY KEY (title, name)
    ) STRICT, WITHOUT ROWID;
DELETE FROM "sqlite_sequence";
INSERT INTO "sqlite_sequence" VALUES('requester',1); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('connection',5); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('session',1); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('api_key',1); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('newcomer',33); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('title',3); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('unit',42); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('file',32); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('news',1); -- check: invented
CREATE TABLE title(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        lead TEXT NOT NULL,                     -- the catalogue whose facts are shown, and whose numbers name the files
        added INTEGER NOT NULL,
        home_root TEXT,                         -- the folder its files go in. Chosen once
        home_path TEXT,
        look TEXT,                              -- only when the owner chose for this title alone
        size TEXT,
        removed INTEGER,                        -- when the owner took it out. It goes for good once no order of it runs
        changed INTEGER NOT NULL DEFAULT 1      -- goes up with every change around it, so that what was worked out can be kept until then
    ) STRICT;
INSERT INTO "title" VALUES(1,'film','tmdb',1798121216,'films','Copperwing (2025)',NULL,NULL,NULL,5); -- check: invented
INSERT INTO "title" VALUES(2,'film','tmdb',1798121216,'films','Marrow & Tin (2023)',NULL,NULL,NULL,5); -- check: invented
INSERT INTO "title" VALUES(3,'show','tvmaze',1798121216,'tv','Sable Junction (2022)',NULL,NULL,NULL,34); -- check: invented
CREATE TABLE track(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('subtitles', 'sound')),
        language TEXT NOT NULL,
        root TEXT,                              -- NULL: inside the file
        path TEXT,
        for_deaf INTEGER NOT NULL DEFAULT 0,
        foreign_only INTEGER NOT NULL DEFAULT 0
    ) STRICT;
CREATE TABLE unit(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        let_go INTEGER
    ) STRICT;
INSERT INTO "unit" VALUES(1,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(2,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(3,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(4,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(5,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(6,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(7,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(8,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(9,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(10,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(11,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(12,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(13,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(14,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(15,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(16,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(17,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(18,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(19,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(20,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(21,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(22,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(23,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(24,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(25,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(26,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(27,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(28,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(29,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(30,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(31,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(32,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(33,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(34,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(35,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(36,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(37,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(38,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(39,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(40,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(41,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(42,3,NULL); -- check: invented
CREATE TABLE unit_facts(
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        airs TEXT NOT NULL DEFAULT '',          -- a day, or a moment with its zone
        minutes INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (unit, catalogue)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "unit_facts" VALUES(1,'tmdb','','2025-11-22',118); -- check: invented
INSERT INTO "unit_facts" VALUES(2,'tmdb','','2023-09-16',97); -- check: invented
INSERT INTO "unit_facts" VALUES(3,'tvmaze','Pilot','2022-04-03T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(4,'tvmaze','The Patient Harvest','2022-04-10T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(5,'tvmaze','The Counterfeit Staircase','2022-04-17T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(6,'tvmaze','The Counterfeit Keyhole','2022-04-24T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(7,'tvmaze','The Upside-Down Orchard','2022-05-01T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(8,'tvmaze','The Copper Kettle','2022-05-08T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(9,'tvmaze','The Reluctant Alibi','2022-05-15T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(10,'tvmaze','The Folded Piano','2022-05-22T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(11,'tvmaze','The Salted Postcard','2022-05-29T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(12,'tvmaze','The Upside-Down Postcard','2022-06-05T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(13,'tvmaze','The Salted Piano','2023-04-02T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(14,'tvmaze','The Wooden Weather','2023-04-09T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(15,'tvmaze','The Second Inheritance','2023-04-16T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(16,'tvmaze','The Patient Staircase','2023-04-23T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(17,'tvmaze','The Second Signal','2023-04-30T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(18,'tvmaze','The Distant Staircase','2023-05-07T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(19,'tvmaze','The Reluctant Anchor','2023-05-14T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(20,'tvmaze','The Late Weather','2023-05-21T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(21,'tvmaze','The Forgotten Signal','2023-05-28T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(22,'tvmaze','The Hollow Anchor','2023-06-04T21:00:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(23,'tvmaze','The Distant Harvest','2025-03-24T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(24,'tvmaze','The Upside-Down Inheritance','2025-03-31T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(25,'tvmaze','The Forgotten Lantern','2025-04-07T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(26,'tvmaze','The Hollow Ferry','2025-04-14T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(27,'tvmaze','The Patient Anchor','2025-04-21T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(28,'tvmaze','The Patient Postcard','2025-04-28T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(29,'tvmaze','The Forgotten Ledger','2025-05-05T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(30,'tvmaze','The Late Orchard','2025-05-12T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(31,'tvmaze','The Reluctant Ladder','2025-05-19T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(32,'tvmaze','The Salted Kettle','2025-05-26T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(33,'tvmaze','The Late Harvest','2027-05-23T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(34,'tvmaze','The Unposted Weather','2027-05-30T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(35,'tvmaze','The Ninth Staircase','2027-06-06T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(36,'tvmaze','The Late Umbrella','2027-06-13T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(37,'tvmaze','The Salted Chimney','2027-06-20T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(38,'tvmaze','The Reluctant Compass','2027-06-27T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(39,'tvmaze','The Salted Anchor','2027-07-04T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(40,'tvmaze','The Folded Lantern','2027-07-11T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(41,'tvmaze','The Borrowed Kettle','2027-07-18T10:21:00-04:00',55); -- check: invented
INSERT INTO "unit_facts" VALUES(42,'tvmaze','The Second Postcard','2027-07-25T10:21:00-04:00',55); -- check: invented
CREATE TABLE unit_ident(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (title, catalogue, key, value)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008000',3); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008001',4); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008002',5); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008003',6); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008004',7); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008005',8); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008006',9); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008007',10); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008008',11); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008009',12); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008010',13); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008011',14); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008012',15); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008013',16); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008014',17); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008015',18); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008016',19); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008017',20); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008018',21); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008019',22); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008020',23); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008021',24); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008022',25); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008023',26); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008024',27); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008025',28); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008026',29); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008027',30); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008028',31); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008029',32); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008030',33); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008031',34); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008032',35); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008033',36); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008034',37); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008035',38); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008036',39); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008037',40); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008038',41); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9008039',42); -- check: invented
CREATE TABLE unsure(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        said TEXT NOT NULL,                     -- why it is not clear
        units TEXT NOT NULL,                    -- which it could be, the likeliest first
        at INTEGER NOT NULL,
        UNIQUE (title, name)
    ) STRICT;
CREATE TABLE want(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        who INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        part TEXT NOT NULL CHECK (part IN ('all', 'new', 'season', 'one')),
        season INTEGER,
        unit INTEGER REFERENCES unit(id) ON DELETE CASCADE,
        answer TEXT NOT NULL CHECK (answer IN ('asked', 'approved', 'declined')),
        at INTEGER NOT NULL,
        key TEXT NOT NULL DEFAULT '',
        CHECK ((part = 'season') = (season IS NOT NULL) AND (part = 'one') = (unit IS NOT NULL))
    ) STRICT;
CREATE INDEX facts_due ON facts(due) WHERE catalogue <> '';
CREATE INDEX ident_value ON ident(key, value);
CREATE INDEX alias_title ON alias(title);
CREATE INDEX unit_title ON unit(title);
CREATE INDEX unit_airs ON unit_facts(airs) WHERE airs <> '';
CREATE INDEX unit_ident_unit ON unit_ident(unit);
CREATE INDEX number_unit ON number(unit);
CREATE INDEX file_title ON file(title);
CREATE INDEX file_added ON file(added);
CREATE INDEX file_unit_unit ON file_unit(unit);
CREATE INDEX track_file ON track(file);
CREATE INDEX want_title ON want(title);
CREATE INDEX want_asked ON want(at) WHERE answer = 'asked';
CREATE UNIQUE INDEX want_key ON want(key) WHERE key <> '';
CREATE INDEX orders_running ON orders(id) WHERE stage <> 'closed';
CREATE INDEX orders_title ON orders(title);
CREATE INDEX noted_title ON noted(title);
CREATE INDEX filing_orders ON filing(orders);
CREATE INDEX filing_open ON filing(to_root, to_path) WHERE done = 0;
CREATE INDEX newcomer_open ON newcomer(next) WHERE asked IS NULL AND left IS NULL;
CREATE INDEX newcomer_file_newcomer ON newcomer_file(newcomer);
CREATE INDEX track_beside ON track(root) WHERE root IS NOT NULL;
CREATE INDEX play_unit ON play(unit);
CREATE INDEX play_began ON play(began);
CREATE INDEX play_seen ON play(server, seen);
CREATE TRIGGER facts_in AFTER INSERT ON facts BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER facts_new AFTER UPDATE ON facts BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER facts_out AFTER DELETE ON facts BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER unit_new AFTER UPDATE ON unit BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER file_in AFTER INSERT ON file BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER file_new AFTER UPDATE ON file BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER file_out AFTER DELETE ON file BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER want_in AFTER INSERT ON want BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER want_new AFTER UPDATE ON want BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER want_out AFTER DELETE ON want BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER orders_in AFTER INSERT ON orders BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER orders_new AFTER UPDATE ON orders BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER noted_in AFTER INSERT ON noted BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER filing_in AFTER INSERT ON filing BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM orders WHERE id = NEW.orders); END;
CREATE TRIGGER filing_new AFTER UPDATE ON filing BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM orders WHERE id = NEW.orders); END;
CREATE TRIGGER filing_out AFTER DELETE ON filing BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM orders WHERE id = OLD.orders); END;
CREATE TRIGGER hunt_in AFTER INSERT ON hunt BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER hunt_new AFTER UPDATE ON hunt BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE INDEX newcomer_gone_newcomer ON newcomer_gone(newcomer);
COMMIT;
PRAGMA user_version = 4;
