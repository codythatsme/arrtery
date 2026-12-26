-- A database as arrtery made it at commit 74410d9, before it weighed more than names. See make.py beside this file.
-- Its owner is rowan, with the password: correct horse battery
BEGIN TRANSACTION;
CREATE TABLE again(unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE, at INTEGER NOT NULL) STRICT;
CREATE TABLE alias(
        id INTEGER PRIMARY KEY,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        name TEXT NOT NULL,
        season INTEGER,
        country TEXT NOT NULL DEFAULT '',
        words TEXT NOT NULL
    ) STRICT;
INSERT INTO "alias" VALUES(1,1,'tvmaze','舟屋',NULL,'JP','舟屋'); -- check: invented
CREATE TABLE allowance(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        per_day INTEGER NOT NULL,
        remains INTEGER NOT NULL,
        renews INTEGER NOT NULL,
        at INTEGER NOT NULL
    ) STRICT;
CREATE TABLE api_key(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        mark BLOB NOT NULL,
        made INTEGER NOT NULL,
        used INTEGER
    , read_only INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE aside(root TEXT NOT NULL, path TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (root, path)) STRICT, WITHOUT ROWID;
CREATE TABLE asking(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        times INTEGER NOT NULL,
        version TEXT NOT NULL
    , at INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE blind(root TEXT NOT NULL, path TEXT NOT NULL, since INTEGER NOT NULL, asked INTEGER, answer INTEGER, PRIMARY KEY (root, path)) STRICT, WITHOUT ROWID;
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
INSERT INTO "connection" VALUES(1,'tmdb','TMDB','{"key":"pretend-tmdb-key"}',1,'','',0,1798261612,1798261612,'[]'); -- check: invented
INSERT INTO "connection" VALUES(2,'tvmaze','TVmaze','{}',2,'','',0,1798261612,1798261612,'[]'); -- check: invented
CREATE TABLE counted(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        by TEXT NOT NULL CHECK (by IN ('aired', 'absolute')),
        season INTEGER NOT NULL,
        episode INTEGER NOT NULL,
        unit INTEGER REFERENCES unit(id) ON DELETE CASCADE,     -- NULL: nobody can say which of ours it is, and it is not the one that has this number in ours
        PRIMARY KEY (title, catalogue, by, season, episode)
    ) STRICT, WITHOUT ROWID;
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
        due INTEGER NOT NULL DEFAULT 0, drawn INTEGER NOT NULL DEFAULT 0,         -- when to ask again
        PRIMARY KEY (title, catalogue)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "facts" VALUES(1,'','Boatyard',2012,'boatyard','boatyard','','','','',0,'',0,0,1798261614,0,0); -- check: invented
INSERT INTO "facts" VALUES(1,'tvmaze','Boatyard',2012,'boatyard','boatyard','It is built again.','','ja','JP',25,'',1,1,1798261614,1807293096,1); -- check: invented
INSERT INTO "facts" VALUES(2,'','The Attic',NULL,'the attic','attic','','','','',0,'',0,0,1798261622,0,0); -- check: invented
INSERT INTO "facts" VALUES(2,'tvmaze','The Attic',2023,'the attic','attic','A family and its attic.','','zh','CN',40,'',1,0,1798261622,1807211061,0); -- check: invented
INSERT INTO "facts" VALUES(3,'','The Night Ferry',NULL,'the night ferry','night ferry','','','','',0,'',0,0,1798261624,0,0); -- check: invented
INSERT INTO "facts" VALUES(3,'tvmaze','The Night Ferry',2016,'the night ferry','night ferry','It leaves at eleven, and nobody saw it come back.','','en','US',50,'',1,0,1798261624,1807740165,0); -- check: invented
INSERT INTO "facts" VALUES(4,'','Isle of Hearts Classic',NULL,'isle of hearts classic','isle of hearts classic','','','','',0,'',0,0,1798261628,0,0); -- check: invented
INSERT INTO "facts" VALUES(4,'tvmaze','Isle of Hearts',2005,'isle of hearts','isle of hearts','The first one.','','en','GB',60,'',1,1,1798261628,1807039710,0); -- check: invented
INSERT INTO "facts" VALUES(5,'','The Ward',1994,'the ward','ward','','','','',0,'',0,0,1798261630,0,0); -- check: invented
INSERT INTO "facts" VALUES(5,'tvmaze','The Ward',2025,'the ward','ward','A hospital that was not.','','en','US',60,'',1,0,1798261630,1807487539,0); -- check: invented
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
INSERT INTO "file" VALUES(1,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E01 - Pilot WEBDL-1080p.mkv',60000,'1080p',1500000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(2,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E02 - The Unposted Orchard WEBDL-1080p.mkv',60000,'1080p',1500000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(3,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E03 - The Hollow Kettle WEBDL-1080p.mkv',60000,'1080p',1500000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(4,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E04 - The Hollow Inheritance WEBDL-1080p.mkv',60000,'1080p',1500000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(5,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E05 - The Missing Orchard WEBDL-1080p.mkv',60000,'1080p',1500000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(6,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E06 - The Counterfeit Ferry WEBDL-1080p.mkv',60000,'1080p',1500000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(7,1,'tv','Boatyard (2012)/Season 01/Boatyard (2012) - S01E07 - The Reunion WEBDL-1080p.mkv',100000,'1080p',0,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(8,2,'tv','The Attic/Season 01/The Attic - S01E01 - Pilot WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(9,2,'tv','The Attic/Season 01/The Attic - S01E02 - The Distant Alibi WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(10,2,'tv','The Attic/Season 01/The Attic - S01E03 - The Quiet Keyhole WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(11,2,'tv','The Attic/Season 01/The Attic - S01E04 - The Upside-Down Chimney WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(12,2,'tv','The Attic/Season 01/The Attic - S01E05 - The Patient Anchor WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(13,2,'tv','The Attic/Season 01/The Attic - S01E06 - The Copper Ferry WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(14,2,'tv','The Attic/Season 01/The Attic - S01E07 - The Ninth Anchor WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(15,2,'tv','The Attic/Season 01/The Attic - S01E08 - The Unposted Orchard WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(16,2,'tv','The Attic/Season 01/The Attic - S01E09 - The Distant Orchard WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(17,2,'tv','The Attic/Season 01/The Attic - S01E10 - The Unposted Staircase WEBDL-1080p.mkv',60000,'1080p',3300000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(18,3,'tv','The Night Ferry/Season 01/The Night Ferry - S01E01 - Pilot WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(19,3,'tv','The Night Ferry/Season 01/The Night Ferry - S01E02 - The Counterfeit Lantern WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(20,3,'tv','The Night Ferry/Season 01/The Night Ferry - S01E03 - The Reluctant Anchor WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(21,3,'tv','The Night Ferry/Season 01/The Night Ferry - S01E04 - The Wooden Chimney WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(22,3,'tv','The Night Ferry/Season 01/The Night Ferry - S01E05 - The Paper Lantern WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(23,3,'tv','The Night Ferry/Season 01/The Night Ferry - S01E06 - The Reluctant Piano WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(24,3,'tv','The Night Ferry/Season 02/The Night Ferry - S02E01 - Pilot WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(25,3,'tv','The Night Ferry/Season 02/The Night Ferry - S02E02 - The Borrowed Ferry WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(26,3,'tv','The Night Ferry/Season 02/The Night Ferry - S02E03 - The Quiet Lantern WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(27,3,'tv','The Night Ferry/Season 02/The Night Ferry - S02E04 - The Counterfeit Umbrella WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(28,3,'tv','The Night Ferry/Season 02/The Night Ferry - S02E05 - The Counterfeit Ledger WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(29,3,'tv','The Night Ferry/Season 02/The Night Ferry - S02E06 - The Forgotten Chimney WEBDL-1080p.mkv',60000,'1080p',3000000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(30,1,'tv','Boatyard (2012)/Season 02/the one with the rope.mkv',100000,NULL,0,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(31,4,'tv','Isle of Hearts Classic/Season 1/01.mkv',60000,'1080p',3600000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(32,4,'tv','Isle of Hearts Classic/Season 1/02.mkv',60000,'1080p',3600000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(33,4,'tv','Isle of Hearts Classic/Season 1/03.mkv',60000,'1080p',3600000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(34,4,'tv','Isle of Hearts Classic/Season 1/04.mkv',60000,'1080p',3600000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(35,4,'tv','Isle of Hearts Classic/Season 1/05.mkv',60000,'1080p',3600000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(36,4,'tv','Isle of Hearts Classic/Season 1/06.mkv',60000,'1080p',3600000,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(37,5,'tv','The Ward (1994)/Season 01/The Ward - S01E01 - Pilot WEBDL-1080p.mkv',60000,'1080p',0,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(38,5,'tv','The Ward (1994)/Season 01/The Ward - S01E02 - The Late Anchor WEBDL-1080p.mkv',60000,'1080p',0,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(39,5,'tv','The Ward (1994)/Season 01/The Ward - S01E03 - The Patient Ladder WEBDL-1080p.mkv',60000,'1080p',0,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
INSERT INTO "file" VALUES(40,5,'tv','The Ward (1994)/Season 01/The Ward - S01E04 - The Quiet Weather WEBDL-1080p.mkv',60000,'1080p',0,0,'','',0,NULL,1798261614,NULL,0); -- check: invented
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
INSERT INTO "file_unit" VALUES(30,0,17); -- check: invented
INSERT INTO "file_unit" VALUES(8,0,19); -- check: invented
INSERT INTO "file_unit" VALUES(9,0,20); -- check: invented
INSERT INTO "file_unit" VALUES(10,0,21); -- check: invented
INSERT INTO "file_unit" VALUES(11,0,22); -- check: invented
INSERT INTO "file_unit" VALUES(12,0,23); -- check: invented
INSERT INTO "file_unit" VALUES(13,0,24); -- check: invented
INSERT INTO "file_unit" VALUES(14,0,25); -- check: invented
INSERT INTO "file_unit" VALUES(15,0,26); -- check: invented
INSERT INTO "file_unit" VALUES(16,0,27); -- check: invented
INSERT INTO "file_unit" VALUES(17,0,28); -- check: invented
INSERT INTO "file_unit" VALUES(18,0,35); -- check: invented
INSERT INTO "file_unit" VALUES(19,0,36); -- check: invented
INSERT INTO "file_unit" VALUES(20,0,37); -- check: invented
INSERT INTO "file_unit" VALUES(21,0,38); -- check: invented
INSERT INTO "file_unit" VALUES(22,0,39); -- check: invented
INSERT INTO "file_unit" VALUES(23,0,40); -- check: invented
INSERT INTO "file_unit" VALUES(24,0,41); -- check: invented
INSERT INTO "file_unit" VALUES(25,0,42); -- check: invented
INSERT INTO "file_unit" VALUES(26,0,44); -- check: invented
INSERT INTO "file_unit" VALUES(27,0,44); -- check: invented
INSERT INTO "file_unit" VALUES(28,0,45); -- check: invented
INSERT INTO "file_unit" VALUES(29,0,46); -- check: invented
INSERT INTO "file_unit" VALUES(31,0,47); -- check: invented
INSERT INTO "file_unit" VALUES(32,0,48); -- check: invented
INSERT INTO "file_unit" VALUES(33,0,49); -- check: invented
INSERT INTO "file_unit" VALUES(34,0,50); -- check: invented
INSERT INTO "file_unit" VALUES(35,0,51); -- check: invented
INSERT INTO "file_unit" VALUES(36,0,52); -- check: invented
INSERT INTO "file_unit" VALUES(37,0,59); -- check: invented
INSERT INTO "file_unit" VALUES(38,0,60); -- check: invented
INSERT INTO "file_unit" VALUES(39,0,61); -- check: invented
INSERT INTO "file_unit" VALUES(40,0,62); -- check: invented
CREATE TABLE filing(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        orders INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        parcel TEXT NOT NULL,
        to_root TEXT NOT NULL,
        to_path TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        rest TEXT NOT NULL                      -- see FilingDoc
    ) STRICT;
CREATE TABLE habit(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        crew TEXT NOT NULL,
        how TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (title, crew)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE heard(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        crew TEXT NOT NULL,
        season INTEGER NOT NULL,
        ways TEXT NOT NULL,
        PRIMARY KEY (title, crew, season)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE hunt(
        unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE,
        looked INTEGER NOT NULL,
        tries INTEGER NOT NULL,
        found INTEGER NOT NULL,
        asks INTEGER NOT NULL
    , said TEXT NOT NULL DEFAULT '', until INTEGER NOT NULL DEFAULT 0, turn INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE ident(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        key TEXT NOT NULL,                      -- 'tmdb', 'tvmaze', 'tvdb', 'imdb'
        value TEXT NOT NULL,
        PRIMARY KEY (title, catalogue, key, value)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "ident" VALUES(2,'','imdb','tt99500501'); -- check: invented
INSERT INTO "ident" VALUES(2,'tmdb','imdb','tt99500501'); -- check: invented
INSERT INTO "ident" VALUES(2,'tvmaze','imdb','tt99500501'); -- check: invented
INSERT INTO "ident" VALUES(4,'tmdb','imdb','tt99500511'); -- check: invented
INSERT INTO "ident" VALUES(4,'tvmaze','imdb','tt99500511'); -- check: invented
INSERT INTO "ident" VALUES(1,'','imdb','tt99500515'); -- check: invented
INSERT INTO "ident" VALUES(1,'tmdb','imdb','tt99500515'); -- check: invented
INSERT INTO "ident" VALUES(1,'tvmaze','imdb','tt99500515'); -- check: invented
INSERT INTO "ident" VALUES(5,'','imdb','tt99500521'); -- check: invented
INSERT INTO "ident" VALUES(5,'tmdb','imdb','tt99500521'); -- check: invented
INSERT INTO "ident" VALUES(5,'tvmaze','imdb','tt99500521'); -- check: invented
INSERT INTO "ident" VALUES(3,'','imdb','tt99500522'); -- check: invented
INSERT INTO "ident" VALUES(3,'tmdb','imdb','tt99500522'); -- check: invented
INSERT INTO "ident" VALUES(3,'tvmaze','imdb','tt99500522'); -- check: invented
INSERT INTO "ident" VALUES(2,'tmdb','tmdb','9500501'); -- check: invented
INSERT INTO "ident" VALUES(4,'tmdb','tmdb','9500511'); -- check: invented
INSERT INTO "ident" VALUES(1,'tmdb','tmdb','9500515'); -- check: invented
INSERT INTO "ident" VALUES(5,'tmdb','tmdb','9500521'); -- check: invented
INSERT INTO "ident" VALUES(3,'tmdb','tmdb','9500522'); -- check: invented
INSERT INTO "ident" VALUES(2,'','tvdb','8900501'); -- check: invented
INSERT INTO "ident" VALUES(2,'tmdb','tvdb','8900501'); -- check: invented
INSERT INTO "ident" VALUES(2,'tvmaze','tvdb','8900501'); -- check: invented
INSERT INTO "ident" VALUES(4,'tmdb','tvdb','8900511'); -- check: invented
INSERT INTO "ident" VALUES(4,'tvmaze','tvdb','8900511'); -- check: invented
INSERT INTO "ident" VALUES(1,'','tvdb','8900515'); -- check: invented
INSERT INTO "ident" VALUES(1,'tmdb','tvdb','8900515'); -- check: invented
INSERT INTO "ident" VALUES(1,'tvmaze','tvdb','8900515'); -- check: invented
INSERT INTO "ident" VALUES(5,'','tvdb','8900521'); -- check: invented
INSERT INTO "ident" VALUES(5,'tmdb','tvdb','8900521'); -- check: invented
INSERT INTO "ident" VALUES(5,'tvmaze','tvdb','8900521'); -- check: invented
INSERT INTO "ident" VALUES(3,'','tvdb','8900522'); -- check: invented
INSERT INTO "ident" VALUES(3,'tmdb','tvdb','8900522'); -- check: invented
INSERT INTO "ident" VALUES(3,'tvmaze','tvdb','8900522'); -- check: invented
INSERT INTO "ident" VALUES(2,'','tvmaze','900501'); -- check: invented
INSERT INTO "ident" VALUES(2,'tvmaze','tvmaze','900501'); -- check: invented
INSERT INTO "ident" VALUES(4,'','tvmaze','900511'); -- check: invented
INSERT INTO "ident" VALUES(4,'tvmaze','tvmaze','900511'); -- check: invented
INSERT INTO "ident" VALUES(1,'','tvmaze','900515'); -- check: invented
INSERT INTO "ident" VALUES(1,'tvmaze','tvmaze','900515'); -- check: invented
INSERT INTO "ident" VALUES(5,'','tvmaze','900521'); -- check: invented
INSERT INTO "ident" VALUES(5,'tvmaze','tvmaze','900521'); -- check: invented
INSERT INTO "ident" VALUES(3,'','tvmaze','900522'); -- check: invented
INSERT INTO "ident" VALUES(3,'tvmaze','tvmaze','900522'); -- check: invented
CREATE TABLE inside(
        file INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE CASCADE,
        bytes INTEGER NOT NULL,                 -- how large it was. Of another size it is another file
        tries INTEGER NOT NULL,                 -- how often somebody began to open it
        at INTEGER NOT NULL DEFAULT 0,          -- when that was done. 0: it never was
        trouble TEXT NOT NULL DEFAULT '',       -- why it does not open
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        codec TEXT NOT NULL DEFAULT '',
        light TEXT NOT NULL DEFAULT ''
    , rate INTEGER NOT NULL DEFAULT 0) STRICT;
INSERT INTO "inside" VALUES(1,60000,1,1798261614,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(2,60000,1,1798261614,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(3,60000,1,1798261614,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(4,60000,1,1798261614,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(5,60000,1,1798261614,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(6,60000,1,1798261614,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(7,100000,1,1798261614,'It does not begin as a video does.',0,0,'','',0); -- check: invented
INSERT INTO "inside" VALUES(8,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(9,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(10,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(11,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(12,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(13,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(14,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(15,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(16,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(17,60000,1,1798261622,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(18,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(19,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(20,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(21,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(22,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(23,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(24,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(25,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(26,60000,1,1798261625,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(27,60000,1,1798261624,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(28,60000,1,1798261624,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(29,60000,1,1798261624,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(30,100000,1,1798261625,'It does not begin as a video does.',0,0,'','',0); -- check: invented
INSERT INTO "inside" VALUES(31,60000,1,1798261628,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(32,60000,1,1798261628,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(33,60000,1,1798261628,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(34,60000,1,1798261628,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(35,60000,1,1798261628,'',1920,1080,'h264','',24000); -- check: invented
INSERT INTO "inside" VALUES(36,60000,1,1798261628,'',1920,1080,'h264','',24000); -- check: invented
CREATE TABLE later(                         -- a catalogue did not answer about this one
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        at INTEGER NOT NULL
    ) STRICT;
CREATE TABLE list_state(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        how TEXT NOT NULL DEFAULT '',
        began INTEGER NOT NULL DEFAULT 0
    ) STRICT;
CREATE TABLE measured(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        units TEXT NOT NULL,
        post TEXT NOT NULL,
        length_ms INTEGER NOT NULL,
        PRIMARY KEY (title, units, post)
    ) STRICT, WITHOUT ROWID;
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
INSERT INTO "newcomer" VALUES(1,'films','Déjà Lune (2022)','',1798261614,0,0,NULL,1798261614,'No film called “Déjà Lune” is known.','[]','',NULL); -- check: invented
INSERT INTO "newcomer" VALUES(2,'films','Holiday 2019','',1798261614,0,0,NULL,NULL,'No film called “Holiday” is known.','[]','',1798261625); -- check: invented
INSERT INTO "newcomer" VALUES(3,'films','The Glass Orchard (2016)','',1798261614,0,0,NULL,1798261614,'There are 2 films called “The Glass Orchard” from 2016.','[{"ids":[{"key":"tmdb","value":"9000501"}],"title":"The Glass Orchard","year":2016,"about":"Apples that nobody can drop.","poster":""},{"ids":[{"key":"tmdb","value":"9000502"}],"title":"The Glass Orchard","year":2016,"about":"A student film about an apple.","poster":""}]','',NULL); -- check: invented
INSERT INTO "newcomer" VALUES(18,'tv','K.T. Moss','',1798261614,0,0,NULL,1798261614,'No show called “K T Moss” is known.','[]','',NULL); -- check: invented
INSERT INTO "newcomer" VALUES(31,'tv','Lamp Street','',1798261614,0,0,NULL,1798261619,'There are 2 shows called “Lamp Street”.','[{"ids":[{"key":"tvmaze","value":"900509"},{"key":"tvdb","value":"8900509"},{"key":"imdb","value":"tt99500509"}],"title":"Lamp Street","year":2012,"about":"A street in Haifa.","poster":""},{"ids":[{"key":"tvmaze","value":"900508"},{"key":"tvdb","value":"8900508"},{"key":"imdb","value":"tt99500508"}],"title":"Lamp Street","year":2019,"about":"A street in Ohio.","poster":""}]','',NULL); -- check: invented
INSERT INTO "newcomer" VALUES(39,'tv','The Attic','',1798261614,0,0,2,1798261622,'9 videos do not say which episodes they are.','[]','',NULL); -- check: invented
CREATE TABLE newcomer_file(
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        newcomer INTEGER NOT NULL REFERENCES newcomer(id) ON DELETE CASCADE,
        PRIMARY KEY (root, path)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "newcomer_file" VALUES('films','Déjà Lune (2022)/Déjà Lune (2022).mkv',60000,1); -- check: invented
INSERT INTO "newcomer_file" VALUES('films','Holiday 2019/beach day.mkv',100000,2); -- check: invented
INSERT INTO "newcomer_file" VALUES('films','The Glass Orchard (2016)/The Glass Orchard (2016).mkv',60000,3); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E01 - Pilot WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E02 - The Salted Ledger WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E03 - The Patient Ladder WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E04 - The Missing Signal WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E05 - The Unposted Harvest WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E06 - The Missing Chimney WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E07 - The Patient Signal WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E08 - The Distant Signal WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E09 - The Missing Umbrella WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E10 - The Wooden Alibi WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E11 - The Counterfeit Umbrella WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E12 - The Forgotten Umbrella WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','K.T. Moss/Season 01/K.T. Moss - S01E13 - The Salted Anchor WEBDL-1080p.mkv',60000,18); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/01.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/02.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/03.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/04.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/05.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/06.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/07.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','Lamp Street/Season 1/08.mkv',60000,31); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E01 - Pilot WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E02 - The Missing Ladder WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E03 - The Unposted Ledger WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E04 - The Ninth Keyhole WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E05 - The Copper Piano WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E06 - The Counterfeit Piano WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E07 - The Paper Compass WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E08 - The Paper Inheritance WEBDL-1080p.mkv',60000,39); -- check: invented
INSERT INTO "newcomer_file" VALUES('tv','The Attic/Season 02/The Attic - S02E09 - The Crooked Ferry WEBDL-1080p.mkv',60000,39); -- check: invented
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
INSERT INTO "news" VALUES(1,1798261614,'question','“the one with the rope.mkv” does not say which episode it is. You can say so on the page of Boatyard.',1,'[]'); -- check: invented
INSERT INTO "news" VALUES(2,1798261622,'question','9 videos in “The Attic” do not say which episodes they are. You can say so on the page of The Attic.',2,'[]'); -- check: invented
INSERT INTO "news" VALUES(3,1798261625,'filed','arrtery went through your folders and knows 29 videos. 17 things need a word from you.',NULL,'[]'); -- check: invented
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
CREATE TABLE notice(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL UNIQUE,
        topic TEXT NOT NULL CHECK (topic IN ('needs', 'asked', 'ready')),
        what TEXT NOT NULL,
        part TEXT NOT NULL DEFAULT '',
        who TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL
    , extent TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '') STRICT;
CREATE TABLE notified(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        upto INTEGER NOT NULL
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
INSERT INTO "number" VALUES(1,'','aired',1,1,1); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,1,1); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',1,1,1); -- check: invented
INSERT INTO "number" VALUES(1,'','aired',1,2,2); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,2,2); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',1,2,2); -- check: invented
INSERT INTO "number" VALUES(1,'','aired',1,3,3); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,3,3); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',1,3,3); -- check: invented
INSERT INTO "number" VALUES(1,'','aired',1,4,4); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,4,4); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',1,4,4); -- check: invented
INSERT INTO "number" VALUES(1,'','aired',1,5,5); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,5,5); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',1,5,5); -- check: invented
INSERT INTO "number" VALUES(1,'','aired',1,6,6); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,6,6); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',1,6,6); -- check: invented
INSERT INTO "number" VALUES(1,'','aired',1,7,7); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,7,7); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,1,7); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,8,8); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,2,8); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,9,9); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,3,9); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,10,10); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,4,10); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,11,11); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,5,11); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,12,12); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,6,12); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,13,13); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,7,13); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,14,14); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,8,14); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,15,15); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,9,15); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,16,16); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,10,16); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,17,17); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,11,17); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','absolute',0,18,18); -- check: invented
INSERT INTO "number" VALUES(1,'tvmaze','aired',2,12,18); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,1,19); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,1,19); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,2,20); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,2,20); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,3,21); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,3,21); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,4,22); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,4,22); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,5,23); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,5,23); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,6,24); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,6,24); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,7,25); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,7,25); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,8,26); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,8,26); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,9,27); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,9,27); -- check: invented
INSERT INTO "number" VALUES(2,'','aired',1,10,28); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,10,28); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,11,29); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,12,30); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,13,31); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,14,32); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,15,33); -- check: invented
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,16,34); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,1,35); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,1,35); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,2,36); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,2,36); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,3,37); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,3,37); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,4,38); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,4,38); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,5,39); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,5,39); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',1,6,40); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,6,40); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,1,41); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,1,41); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,2,42); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,2,42); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,3,43); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,3,44); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,4,44); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,4,44); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,5,45); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,5,45); -- check: invented
INSERT INTO "number" VALUES(3,'','aired',2,6,46); -- check: invented
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,6,46); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',1,1,47); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',1,2,48); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',1,3,49); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',1,4,50); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',1,5,51); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',1,6,52); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',2,1,53); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',2,2,54); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',2,3,55); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',2,4,56); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',2,5,57); -- check: invented
INSERT INTO "number" VALUES(4,'tvmaze','aired',2,6,58); -- check: invented
INSERT INTO "number" VALUES(5,'','aired',1,1,59); -- check: invented
INSERT INTO "number" VALUES(5,'tvmaze','aired',1,1,59); -- check: invented
INSERT INTO "number" VALUES(5,'','aired',1,2,60); -- check: invented
INSERT INTO "number" VALUES(5,'tvmaze','aired',1,2,60); -- check: invented
INSERT INTO "number" VALUES(5,'','aired',1,3,61); -- check: invented
INSERT INTO "number" VALUES(5,'tvmaze','aired',1,3,61); -- check: invented
INSERT INTO "number" VALUES(5,'','aired',1,4,62); -- check: invented
INSERT INTO "number" VALUES(5,'tvmaze','aired',1,4,62); -- check: invented
INSERT INTO "number" VALUES(5,'tvmaze','aired',1,5,63); -- check: invented
INSERT INTO "number" VALUES(5,'tvmaze','aired',1,6,64); -- check: invented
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
INSERT INTO "owner" VALUES(1,'rowan','$argon2id$v=19$m=1024,t=1,p=1$2ZANieBI0M/mFUTVAnrtHg$KV5BHxWuGBcYjr0QISd/InmiDkmPA/+LzfTigXP+jqg',1798261612); -- check: invented
CREATE TABLE parcel(
        orders INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
        body BLOB NOT NULL,
        rest TEXT NOT NULL
    ) STRICT;
CREATE TABLE pardon(unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE, at INTEGER NOT NULL) STRICT;
CREATE TABLE pick(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        units TEXT NOT NULL,
        source INTEGER NOT NULL,
        offer TEXT NOT NULL,                    -- see OfferDoc
        at INTEGER NOT NULL
    , instead TEXT NOT NULL DEFAULT '[]', tries INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL DEFAULT 0, said TEXT NOT NULL DEFAULT '') STRICT;
CREATE TABLE place_changed(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        gone INTEGER NOT NULL,
        at INTEGER NOT NULL,
        UNIQUE (root, path)
    ) STRICT;
CREATE TABLE placed(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file INTEGER NOT NULL,
        units TEXT NOT NULL,
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        print TEXT NOT NULL,                    -- of what was written. Anything else there is somebody else's
        language TEXT NOT NULL,
        foreign_only INTEGER NOT NULL,
        for_deaf INTEGER NOT NULL,
        connection INTEGER NOT NULL,
        key TEXT NOT NULL,
        name TEXT NOT NULL,                     -- what they were made for, as their site says
        video TEXT NOT NULL,                    -- the path of the video, how large it is and how long it runs, as they were made for
        video_bytes INTEGER NOT NULL,
        video_ms INTEGER NOT NULL,
        at INTEGER NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        UNIQUE (root, path)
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
    , finished INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE poster(
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        address TEXT NOT NULL,                  -- where it was fetched from
        file TEXT NOT NULL DEFAULT '',          -- its name in the posters folder. '': it could not be had
        kind TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL
    ) STRICT;
CREATE TABLE quest(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        language TEXT NOT NULL,
        foreign_only INTEGER NOT NULL,
        connection INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        looked INTEGER NOT NULL,
        tries INTEGER NOT NULL,
        next INTEGER NOT NULL,
        said TEXT NOT NULL,                     -- why there are none
        PRIMARY KEY (file, language, foreign_only, connection)
    ) STRICT, WITHOUT ROWID;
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
        requester INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE, name TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (connection, key)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE rested(title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE, until INTEGER NOT NULL) STRICT;
CREATE TABLE root(
        id TEXT PRIMARY KEY,                    -- 'films' or 'tv'
        path TEXT NOT NULL,
        mark TEXT NOT NULL DEFAULT '',          -- what is in the small file we left at its top. '': we never left one
        swept INTEGER NOT NULL DEFAULT 0,       -- when it was last gone through to the end
        away TEXT NOT NULL DEFAULT '',          -- why nothing there was believed the last time
        since INTEGER NOT NULL DEFAULT 0,       -- when that began, or ended
        free INTEGER,
        total INTEGER
    , known TEXT NOT NULL DEFAULT '', came INTEGER NOT NULL DEFAULT 0, blind TEXT NOT NULL DEFAULT '', odd INTEGER NOT NULL DEFAULT 0, sure TEXT NOT NULL DEFAULT '', again INTEGER NOT NULL DEFAULT 0) STRICT, WITHOUT ROWID;
INSERT INTO "root" VALUES('films','@MEDIA@/films','a834cd9809038332bd2338d0',1798261614,'',0,NULL,NULL,'@MEDIA@/films',1798261614,'',0,'',0); -- check: invented
INSERT INTO "root" VALUES('tv','@MEDIA@/tv','e6dce0b952bfdfa58498dce2',1798261614,'',0,NULL,NULL,'@MEDIA@/tv',1798261614,'',0,'',0); -- check: invented
CREATE TABLE root_count(                    -- how many videos were in it, whatever they are
        root TEXT PRIMARY KEY,
        path TEXT NOT NULL,
        videos INTEGER NOT NULL,
        at INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID;
INSERT INTO "root_count" VALUES('films','@MEDIA@/films',3,1798261612); -- check: invented
INSERT INTO "root_count" VALUES('tv','@MEDIA@/tv',70,1798261612); -- check: invented
CREATE TABLE second(
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        asked INTEGER NOT NULL,
        due INTEGER NOT NULL,
        believed INTEGER NOT NULL
    ) STRICT;
INSERT INTO "second" VALUES(1,'tmdb',1798261614,1811221614,1); -- check: invented
INSERT INTO "second" VALUES(2,'tmdb',1798261622,1811221622,1); -- check: invented
INSERT INTO "second" VALUES(3,'tmdb',1798261624,1811221624,1); -- check: invented
INSERT INTO "second" VALUES(4,'tmdb',1798261628,1811221628,1); -- check: invented
INSERT INTO "second" VALUES(5,'tmdb',1798261630,1811221630,1); -- check: invented
CREATE TABLE server_state(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        looked INTEGER NOT NULL DEFAULT 0,
        past INTEGER,                           -- NULL: never
        places INTEGER NOT NULL
    ) STRICT;
CREATE TABLE session(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mark BLOB NOT NULL,
        made INTEGER NOT NULL,
        seen INTEGER NOT NULL
    ) STRICT;
INSERT INTO "session" VALUES(1,X'CC1559D2E8238757CF6597CED31831866EB2D1F510C35D2D82478D111139F82B',1798261612,1798261612); -- check: invented
CREATE TABLE setting(name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO "setting" VALUES('backups.last','1798261612'); -- check: invented
INSERT INTO "setting" VALUES('backups.snag',''); -- check: invented
INSERT INTO "setting" VALUES('backups.tried','1798261612'); -- check: invented
INSERT INTO "setting" VALUES('known_browsers','3ius-cId6wkL96ZH8yaos3ZholScY-ICfo7bLCSrif8'); -- check: invented
INSERT INTO "setting" VALUES('me','b2cdcfe09f'); -- check: invented
INSERT INTO "setting" VALUES('recognition.done','1798261625'); -- check: invented
INSERT INTO "setting" VALUES('running',''); -- check: invented
INSERT INTO "setting" VALUES('setup','done'); -- check: invented
INSERT INTO "setting" VALUES('version','0.1.0'); -- check: invented
CREATE TABLE settled(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        units TEXT NOT NULL,                    -- []: it is nothing of this title
        at INTEGER NOT NULL,
        PRIMARY KEY (title, name)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "settled" VALUES(1,'Boatyard (2012)/Season 02/the one with the rope.mkv','[17]',1798261625); -- check: invented
CREATE TABLE source(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        mark TEXT NOT NULL DEFAULT '',          -- its own bookmark: what came after it is new
        looked INTEGER NOT NULL DEFAULT 0,      -- when it was last asked for what is new
        per_day INTEGER NOT NULL DEFAULT 0,     -- how many questions it allows. 0: it does not say
        used INTEGER NOT NULL DEFAULT 0,
        renews INTEGER NOT NULL DEFAULT 0       -- when its next day begins
    ) STRICT;
CREATE TABLE spurned(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        connection INTEGER NOT NULL,
        key TEXT NOT NULL,
        said TEXT NOT NULL,
        PRIMARY KEY (file, connection, key)
    ) STRICT, WITHOUT ROWID;
DELETE FROM "sqlite_sequence";
INSERT INTO "sqlite_sequence" VALUES('requester',1); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('connection',2); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('session',1); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('newcomer',73); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('title',5); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('unit',64); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('file',40); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('unsure',10); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('news',3); -- check: invented
INSERT INTO "sqlite_sequence" VALUES('track',34); -- check: invented
CREATE TABLE stray(grabber INTEGER NOT NULL, job TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (grabber, job)) STRICT, WITHOUT ROWID;
CREATE TABLE suggestion(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        units TEXT NOT NULL,
        source INTEGER NOT NULL,
        offer TEXT NOT NULL,
        look TEXT,
        why TEXT NOT NULL,
        made INTEGER NOT NULL,
        answer INTEGER,                         -- 1: yes, 0: no
        answered INTEGER NOT NULL DEFAULT 0
    , instead TEXT NOT NULL DEFAULT '[]') STRICT;
CREATE TABLE taken_out(
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        key TEXT NOT NULL,                      -- the number of a catalogue
        value TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (kind, key, value)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE text_wish(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        language TEXT NOT NULL,
        foreign_only INTEGER NOT NULL,
        what TEXT NOT NULL CHECK (what IN ('look', 'take', 'leave')),
        connection INTEGER NOT NULL DEFAULT 0,
        caption TEXT NOT NULL DEFAULT '',       -- see CaptionDoc
        at INTEGER NOT NULL,
        PRIMARY KEY (file, language, foreign_only)
    ) STRICT, WITHOUT ROWID;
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
    , reads TEXT) STRICT;
INSERT INTO "title" VALUES(1,'show','tvmaze',1798261614,'tv','Boatyard (2012)',NULL,NULL,NULL,19,NULL); -- check: invented
INSERT INTO "title" VALUES(2,'show','tvmaze',1798261622,'tv','The Attic',NULL,NULL,NULL,25,NULL); -- check: invented
INSERT INTO "title" VALUES(3,'show','tvmaze',1798261624,'tv','The Night Ferry',NULL,NULL,NULL,29,NULL); -- check: invented
INSERT INTO "title" VALUES(4,'show','tvmaze',1798261628,'tv','Isle of Hearts Classic',NULL,NULL,NULL,17,NULL); -- check: invented
INSERT INTO "title" VALUES(5,'show','tvmaze',1798261630,'tv','The Ward (1994)',NULL,NULL,NULL,9,NULL); -- check: invented
CREATE TABLE told(
        server INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        place INTEGER NOT NULL REFERENCES place_changed(id) ON DELETE CASCADE,
        times INTEGER NOT NULL,                 -- how often it was told
        looks INTEGER NOT NULL,                 -- and how often it was asked since
        next INTEGER NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (server, place)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE track(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('subtitles', 'sound')),
        language TEXT NOT NULL,
        root TEXT,                              -- NULL: inside the file
        path TEXT,
        for_deaf INTEGER NOT NULL DEFAULT 0,
        foreign_only INTEGER NOT NULL DEFAULT 0
    , pictures INTEGER NOT NULL DEFAULT 0) STRICT;
INSERT INTO "track" VALUES(1,6,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(2,5,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(3,4,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(4,3,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(5,2,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(6,1,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(7,17,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(8,16,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(9,15,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(10,14,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(11,13,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(12,12,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(13,11,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(14,10,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(15,9,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(16,8,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(17,29,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(18,28,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(19,27,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(20,26,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(21,25,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(22,24,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(23,23,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(24,22,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(25,21,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(26,20,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(27,19,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(28,18,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(29,36,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(30,35,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(31,34,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(32,33,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(33,32,'sound','en',NULL,NULL,0,0,0); -- check: invented
INSERT INTO "track" VALUES(34,31,'sound','en',NULL,NULL,0,0,0); -- check: invented
CREATE TABLE unit(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        let_go INTEGER
    ) STRICT;
INSERT INTO "unit" VALUES(1,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(2,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(3,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(4,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(5,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(6,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(7,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(8,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(9,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(10,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(11,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(12,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(13,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(14,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(15,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(16,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(17,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(18,1,NULL); -- check: invented
INSERT INTO "unit" VALUES(19,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(20,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(21,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(22,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(23,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(24,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(25,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(26,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(27,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(28,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(29,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(30,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(31,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(32,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(33,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(34,2,NULL); -- check: invented
INSERT INTO "unit" VALUES(35,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(36,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(37,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(38,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(39,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(40,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(41,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(42,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(43,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(44,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(45,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(46,3,NULL); -- check: invented
INSERT INTO "unit" VALUES(47,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(48,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(49,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(50,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(51,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(52,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(53,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(54,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(55,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(56,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(57,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(58,4,NULL); -- check: invented
INSERT INTO "unit" VALUES(59,5,NULL); -- check: invented
INSERT INTO "unit" VALUES(60,5,NULL); -- check: invented
INSERT INTO "unit" VALUES(61,5,NULL); -- check: invented
INSERT INTO "unit" VALUES(62,5,NULL); -- check: invented
INSERT INTO "unit" VALUES(63,5,NULL); -- check: invented
INSERT INTO "unit" VALUES(64,5,NULL); -- check: invented
CREATE TABLE unit_absent(
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        since INTEGER NOT NULL,
        looks INTEGER NOT NULL,
        PRIMARY KEY (unit, catalogue)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE unit_facts(
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        airs TEXT NOT NULL DEFAULT '',          -- a day, or a moment with its zone
        minutes INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (unit, catalogue)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "unit_facts" VALUES(1,'tvmaze','Pilot','2012-02-04T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(2,'tvmaze','The Unposted Orchard','2012-02-11T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(3,'tvmaze','The Hollow Kettle','2012-02-18T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(4,'tvmaze','The Hollow Inheritance','2012-02-25T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(5,'tvmaze','The Missing Orchard','2012-03-03T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(6,'tvmaze','The Counterfeit Ferry','2012-03-10T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(7,'tvmaze','The Second Inheritance','2016-07-01T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(8,'tvmaze','The Salted Compass','2016-07-08T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(9,'tvmaze','The Unposted Postcard','2016-07-15T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(10,'tvmaze','The Wooden Ferry','2016-07-22T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(11,'tvmaze','The Unposted Ferry','2016-07-29T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(12,'tvmaze','The Paper Harvest','2016-08-05T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(13,'tvmaze','The Hollow Piano','2016-08-12T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(14,'tvmaze','The Wooden Ladder','2016-08-19T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(15,'tvmaze','The Salted Signal','2016-08-26T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(16,'tvmaze','The Reluctant Ledger','2016-09-02T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(17,'tvmaze','The Paper Umbrella','2016-09-09T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(18,'tvmaze','The Paper Signal','2016-09-16T21:00:00+09:00',25); -- check: invented
INSERT INTO "unit_facts" VALUES(19,'tvmaze','Episode 1','2023-02-01T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(20,'tvmaze','Episode 2','2023-02-02T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(21,'tvmaze','Episode 3','2023-02-03T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(22,'tvmaze','Episode 4','2023-02-04T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(23,'tvmaze','Episode 5','2023-02-05T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(24,'tvmaze','Episode 6','2023-02-06T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(25,'tvmaze','Episode 7','2023-02-07T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(26,'tvmaze','Episode 8','2023-02-08T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(27,'tvmaze','Episode 9','2023-02-09T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(28,'tvmaze','Episode 10','2023-02-10T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(29,'tvmaze','Episode 11','2023-02-11T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(30,'tvmaze','Episode 12','2023-02-12T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(31,'tvmaze','Episode 13','2023-02-13T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(32,'tvmaze','Episode 14','2023-02-14T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(33,'tvmaze','Episode 15','2023-02-15T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(34,'tvmaze','Episode 16','2023-02-16T21:00:00+08:00',40); -- check: invented
INSERT INTO "unit_facts" VALUES(35,'tvmaze','Pilot','2016-02-02T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(36,'tvmaze','The Counterfeit Lantern','2016-02-09T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(37,'tvmaze','The Reluctant Anchor','2016-02-16T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(38,'tvmaze','The Wooden Chimney','2016-02-23T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(39,'tvmaze','The Paper Lantern','2016-03-01T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(40,'tvmaze','The Reluctant Piano','2016-03-08T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(41,'tvmaze','The Hollow Compass','2018-02-06T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(42,'tvmaze','The Reluctant Compass','2018-02-13T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(43,'tvmaze','The Reluctant Inheritance','2018-02-20T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(44,'tvmaze','The Quiet Lantern','2018-02-27T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(45,'tvmaze','The Wooden Anchor','2018-03-06T21:00:00-05:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(46,'tvmaze','The Missing Inheritance','2018-03-13T21:00:00-04:00',50); -- check: invented
INSERT INTO "unit_facts" VALUES(47,'tvmaze','Episode 1','2005-07-10T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(48,'tvmaze','Episode 2','2005-07-11T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(49,'tvmaze','Episode 3','2005-07-12T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(50,'tvmaze','Episode 4','2005-07-13T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(51,'tvmaze','Episode 5','2005-07-14T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(52,'tvmaze','Episode 6','2005-07-15T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(53,'tvmaze','Episode 1','2006-07-17T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(54,'tvmaze','Episode 2','2006-07-18T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(55,'tvmaze','Episode 3','2006-07-19T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(56,'tvmaze','Episode 4','2006-07-20T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(57,'tvmaze','Episode 5','2006-07-21T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(58,'tvmaze','Episode 6','2006-07-22T21:00:00+01:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(59,'tvmaze','Pilot','2025-03-02T21:00:00-05:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(60,'tvmaze','The Counterfeit Compass','2025-03-09T21:00:00-04:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(61,'tvmaze','The Copper Ladder','2025-03-16T21:00:00-04:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(62,'tvmaze','The Copper Ferry','2025-03-23T21:00:00-04:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(63,'tvmaze','The Forgotten Chimney','2025-03-30T21:00:00-04:00',60); -- check: invented
INSERT INTO "unit_facts" VALUES(64,'tvmaze','The Missing Umbrella','2025-04-06T21:00:00-04:00',60); -- check: invented
CREATE TABLE unit_ident(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (title, catalogue, key, value)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515000',1); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515001',2); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515002',3); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515003',4); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515004',5); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515005',6); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515006',7); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515007',8); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515008',9); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515009',10); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515010',11); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515011',12); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515012',13); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515013',14); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515014',15); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515015',16); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515016',17); -- check: invented
INSERT INTO "unit_ident" VALUES(1,'tvmaze','tvmaze','9515017',18); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501000',19); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501001',20); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501002',21); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501003',22); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501004',23); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501005',24); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501006',25); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501007',26); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501008',27); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501009',28); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501010',29); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501011',30); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501012',31); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501013',32); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501014',33); -- check: invented
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9501015',34); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522000',35); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522001',36); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522002',37); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522003',38); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522004',39); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522005',40); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522006',41); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522007',42); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522008',43); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522009',44); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522010',45); -- check: invented
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9522011',46); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511000',47); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511001',48); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511002',49); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511003',50); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511004',51); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511005',52); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511006',53); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511007',54); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511008',55); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511009',56); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511010',57); -- check: invented
INSERT INTO "unit_ident" VALUES(4,'tvmaze','tvmaze','9511011',58); -- check: invented
INSERT INTO "unit_ident" VALUES(5,'tvmaze','tvmaze','9521000',59); -- check: invented
INSERT INTO "unit_ident" VALUES(5,'tvmaze','tvmaze','9521001',60); -- check: invented
INSERT INTO "unit_ident" VALUES(5,'tvmaze','tvmaze','9521002',61); -- check: invented
INSERT INTO "unit_ident" VALUES(5,'tvmaze','tvmaze','9521003',62); -- check: invented
INSERT INTO "unit_ident" VALUES(5,'tvmaze','tvmaze','9521004',63); -- check: invented
INSERT INTO "unit_ident" VALUES(5,'tvmaze','tvmaze','9521005',64); -- check: invented
CREATE TABLE unsure(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        said TEXT NOT NULL,                     -- why it is not clear
        units TEXT NOT NULL,                    -- which it could be, the likeliest first
        at INTEGER NOT NULL,
        UNIQUE (title, name)
    ) STRICT;
INSERT INTO "unsure" VALUES(2,2,'The Attic/Season 02/The Attic - S02E01 - Pilot WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(3,2,'The Attic/Season 02/The Attic - S02E02 - The Missing Ladder WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(4,2,'The Attic/Season 02/The Attic - S02E03 - The Unposted Ledger WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(5,2,'The Attic/Season 02/The Attic - S02E04 - The Ninth Keyhole WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(6,2,'The Attic/Season 02/The Attic - S02E05 - The Copper Piano WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(7,2,'The Attic/Season 02/The Attic - S02E06 - The Counterfeit Piano WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(8,2,'The Attic/Season 02/The Attic - S02E07 - The Paper Compass WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(9,2,'The Attic/Season 02/The Attic - S02E08 - The Paper Inheritance WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
INSERT INTO "unsure" VALUES(10,2,'The Attic/Season 02/The Attic - S02E09 - The Crooked Ferry WEBDL-1080p.mkv','That is not in the list of episodes.','[]',1798261622); -- check: invented
CREATE TABLE want(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        who INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        part TEXT NOT NULL CHECK (part IN ('all', 'new', 'season', 'one')),
        season INTEGER,
        unit INTEGER REFERENCES unit(id) ON DELETE CASCADE,
        answer TEXT NOT NULL CHECK (answer IN ('asked', 'approved', 'declined')),
        at INTEGER NOT NULL,
        key TEXT NOT NULL DEFAULT '', early INTEGER NOT NULL DEFAULT 0, back INTEGER NOT NULL DEFAULT 1,
        CHECK ((part = 'season') = (season IS NOT NULL) AND (part = 'one') = (unit IS NOT NULL))
    ) STRICT;
CREATE TABLE wish(
        key TEXT PRIMARY KEY,                   -- the part it came through, and what that calls it
        connection INTEGER NOT NULL,
        who INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        name TEXT NOT NULL,
        year INTEGER,
        ids TEXT NOT NULL,
        fleeting INTEGER NOT NULL,
        standing TEXT NOT NULL CHECK (standing IN ('nameless', 'taken', 'at_hand', 'removed', 'gone')),
        want INTEGER,                           -- the Want it became
        made INTEGER NOT NULL DEFAULT 0,        -- 1: its title is here only because of it
        verdict TEXT NOT NULL DEFAULT '' CHECK (verdict IN ('', 'declined', 'removed')),    -- what the owner did about it, for should it come back
        said INTEGER NOT NULL DEFAULT 0,        -- 1: the owner was told that a title they took out is still on this list
        heard INTEGER NOT NULL,
        missed INTEGER NOT NULL DEFAULT 0,
        since INTEGER NOT NULL DEFAULT 0,
        tries INTEGER NOT NULL DEFAULT 0,       -- how often its name was looked up
        next INTEGER NOT NULL DEFAULT 0
    , off INTEGER NOT NULL DEFAULT 0, was INTEGER, passed INTEGER NOT NULL DEFAULT 0) STRICT, WITHOUT ROWID;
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
CREATE TRIGGER again_in AFTER INSERT ON again BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER again_out AFTER DELETE ON again BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = OLD.unit); END;
CREATE TRIGGER again_over AFTER INSERT ON file_unit BEGIN DELETE FROM again WHERE unit = NEW.unit; END;
CREATE INDEX suggestion_title ON suggestion(title);
CREATE INDEX requester_key_requester ON requester_key(requester);
CREATE INDEX play_person ON play(server, person, began);
CREATE INDEX play_loose ON play(id) WHERE unit IS NULL;
CREATE INDEX told_place ON told(place);
CREATE INDEX wish_connection ON wish(connection);
CREATE INDEX wish_who ON wish(who);
CREATE INDEX wish_want ON wish(want) WHERE want IS NOT NULL;
CREATE TRIGGER want_ended AFTER DELETE ON want BEGIN UPDATE wish SET standing = 'removed', want = NULL, verdict = 'removed', said = 0 WHERE want = OLD.id; END;
CREATE TRIGGER pick_in AFTER INSERT ON pick BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER pick_new AFTER UPDATE ON pick BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER pick_out AFTER DELETE ON pick BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE INDEX orders_ended ON orders(grabber, ended) WHERE stage IN ('leaving', 'closed');
CREATE INDEX orders_wasted ON orders(ended) WHERE how IN ('bad damaged', 'bad unfit');
CREATE TRIGGER pardon_in AFTER INSERT ON pardon BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER pardon_new AFTER UPDATE ON pardon BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE INDEX counted_unit ON counted(unit) WHERE unit IS NOT NULL;
CREATE TRIGGER second_in AFTER INSERT ON second BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER second_new AFTER UPDATE ON second BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER second_out AFTER DELETE ON second BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
COMMIT;
PRAGMA user_version = 14;
