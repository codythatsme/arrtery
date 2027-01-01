PRAGMA application_id = 1634890356;
PRAGMA user_version = 2;
CREATE TABLE alias(
        id INTEGER PRIMARY KEY,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        name TEXT NOT NULL,
        season INTEGER,
        country TEXT NOT NULL DEFAULT '',
        words TEXT NOT NULL
    ) STRICT;
CREATE TABLE api_key(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        mark BLOB NOT NULL,
        made INTEGER NOT NULL,
        used INTEGER,
        read_only INTEGER NOT NULL DEFAULT 0    -- 1: it opens what may be looked at, and changes nothing
    ) STRICT;
INSERT INTO "api_key" VALUES(1,'Doorbell',X'F0BF8805A13484A6F7E52FFDFDAFAD1F4EB109F342409236317976CD2C37BC85',1798795436,NULL,1);
CREATE TABLE caption(root TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY (root, path)) STRICT, WITHOUT ROWID;
INSERT INTO "caption" VALUES('films','Copperwing (2025)/Copperwing (2025) 1080p.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E01 - Pilot.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E02 - The Ninth Chimney.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E03 - The Patient Compass.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E04 - The Salted Orchard.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E05 - The Reluctant Inheritance.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E06 - The Quiet Compass.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E07 - The Second Ferry.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E08 - The Counterfeit Harvest.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E01 - The Upside-Down Staircase.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E02 - The Second Anchor.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E03 - The Upside-Down Teaspoon.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E04 - The Reluctant Anchor.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E05 - The Counterfeit Piano.en.srt');
INSERT INTO "caption" VALUES('tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E06 - The Late Harvest.en.srt');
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
INSERT INTO "connection" VALUES(1,'tmdb','TMDB','{"key":"mock-tmdb-key"}',1,'','',0,1798795432,1798795432,'[]');
INSERT INTO "connection" VALUES(2,'tvmaze','TVmaze','{}',2,'','',0,1798795432,1798795432,'[]');
INSERT INTO "connection" VALUES(3,'newznab','Harbour Index','{"address":"http://127.0.0.1:55892/newznab","key":"mock-newznab-key"}',3,'','',0,1798795434,1798795435,'[]');
INSERT INTO "connection" VALUES(4,'torznab','Tide Pool','{"address":"http://127.0.0.1:55892/torznab/1","key":"mock-torznab-key"}',4,'','',0,1798795435,1798795435,'[]');
INSERT INTO "connection" VALUES(5,'sabnzbd','SABnzbd','{"address":"http://127.0.0.1:55892/sabnzbd","key":"mock-sabnzbd-key"}',5,'','',0,1798795435,1798795435,'[]');
INSERT INTO "connection" VALUES(6,'qbittorrent','qBittorrent','{"address":"http://127.0.0.1:55892/qbittorrent","name":"admin","password":"mock-qbittorrent-password"}',6,'','',0,1798795435,1798795435,'[]');
INSERT INTO "connection" VALUES(7,'opensubtitles','OpenSubtitles','{"name":"rowanhale","password":"mock-password"}',7,'','',0,1798795436,1798795437,'[]');
INSERT INTO "connection" VALUES(8,'plex','Plex','{"address":"http://127.0.0.1:55892/plex","token":"mock-plex-token"}',8,'','',0,1798795436,1798795437,'[]');
INSERT INTO "connection" VALUES(9,'jellyfin','Jellyfin','{"address":"http://127.0.0.1:55892/jellyfin","key":"mock-jellyfin-key"}',9,'','',0,1798795436,1798795437,'[]');
INSERT INTO "connection" VALUES(10,'plex.watchlist','Plex watchlists','{"token":"mock-plex-token"}',10,'','',0,1798795438,1798795439,'[]');
CREATE TABLE counter(name TEXT PRIMARY KEY, last INTEGER NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO "counter" VALUES('download',1);
CREATE TABLE crash_guard(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        times INTEGER NOT NULL,
        version TEXT NOT NULL,
        at INTEGER NOT NULL DEFAULT 0
    ) STRICT;
CREATE TABLE delivery(
        connection INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        event INTEGER NOT NULL REFERENCES event(id) ON DELETE CASCADE,
        PRIMARY KEY(connection, event)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE dispatch(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        upto INTEGER NOT NULL,
        expires INTEGER NOT NULL,
        message TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        retry INTEGER NOT NULL DEFAULT 0
    ) STRICT;
CREATE TABLE doubt(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        folder TEXT NOT NULL,                   -- or the video itself, when it lies loose among others
        server INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        PRIMARY KEY (title, folder)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE download (
        id INTEGER PRIMARY KEY,
        rev INTEGER NOT NULL,
        title INTEGER REFERENCES title(id) ON DELETE CASCADE,
        album INTEGER REFERENCES music_album(id) ON DELETE CASCADE,
        song INTEGER REFERENCES music_song(id) ON DELETE CASCADE,
        downloader INTEGER NOT NULL,
        source INTEGER NOT NULL,
        stage TEXT NOT NULL CHECK (stage IN ('asked', 'held', 'leaving', 'closed')),
        how TEXT NOT NULL DEFAULT '',
        post TEXT NOT NULL,
        season INTEGER,
        crew TEXT NOT NULL,
        resolution TEXT,
        urgency TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        made INTEGER NOT NULL,
        ended INTEGER NOT NULL,
        blocked_by INTEGER REFERENCES release_block(id) ON DELETE SET NULL,
        rest TEXT NOT NULL,
        CHECK ((title IS NOT NULL) + (album IS NOT NULL) + (song IS NOT NULL) = 1)
    ) STRICT;
INSERT INTO "download" VALUES(1,14,4,NULL,NULL,5,3,'closed','filed','Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR',NULL,'HARBR','1080p','now',4938954407,1798795439,1798795446,NULL,'{"units":[18],"what":"Grandmother Versus the Moon","replaces":false,"prints":["offer:3:e77ff8191ab83d05d83336c90a612866","article:a10:8594ab78980ddfbb29b4.06.3@mock.example","article:b9:8594ab78980ddfbb29b4.06.3@mock.example","article:a10:8594ab78980ddfbb29b4.02.3@mock.example","article:b9:8594ab78980ddfbb29b4.02.3@mock.example","article:a10:8594ab78980ddfbb29b4.15.2@mock.example","article:b9:8594ab78980ddfbb29b4.15.2@mock.example","article:a10:8594ab78980ddfbb29b4.11.2@mock.example","article:b9:8594ab78980ddfbb29b4.11.2@mock.example","article:a10:8594ab78980ddfbb29b4.01.1@mock.example","article:b9:8594ab78980ddfbb29b4.01.1@mock.example","guid:127.0.0.1:55892:e77ff8191ab83d05d83336c90a612866"],"holds":1,"untold":false,"skip":[],"passwords":[],"taken":["Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR.[e575a1a8d1-1]"],"refused":[],"unsure":[],"filled":[18],"absent":0,"together":false,"looked":1798795446,"moved":1798795446,"still":0,"job":{"id":"e575a1a8d1-1","title":"Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR","state":{"is":"done","problem":null,"doing":"","fault":null},"got":4938954407,"bytes":4938954407},"last_problem":null,"chosen":false,"goes_by":null,"begun":false,"instead":[],"rivals":null}');
CREATE TABLE event(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        action TEXT NOT NULL,
        outcome TEXT NOT NULL,
        source TEXT NOT NULL,
        external_id TEXT,
        title INTEGER,
        job TEXT NOT NULL,
        trace TEXT NOT NULL,
        duration_ms INTEGER,
        said TEXT NOT NULL
    ) STRICT;
INSERT INTO "event" VALUES(1,1798795432,'backup.completed','success','arrtery',NULL,NULL,'backup','',NULL,'Backup completed');
INSERT INTO "event" VALUES(2,1798795434,'scan.started','started','arrtery',NULL,NULL,'scan:tv','scan:tv:1798795434',NULL,'Scan started · shows');
INSERT INTO "event" VALUES(3,1798795434,'scan.started','started','arrtery',NULL,NULL,'scan:films','scan:films:1798795434',NULL,'Scan started · films');
INSERT INTO "event" VALUES(4,1798795434,'scan.completed','success','arrtery',NULL,NULL,'scan:films','scan:films:1798795434',12,'Scan completed · films');
INSERT INTO "event" VALUES(5,1798795434,'scan.completed','success','arrtery',NULL,NULL,'scan:tv','scan:tv:1798795434',16,'Scan completed · shows');
INSERT INTO "event" VALUES(6,1798795434,'library.added','success','arrtery',NULL,1,'title:1','title:1',NULL,'Title added · Copperwing');
INSERT INTO "event" VALUES(7,1798795434,'library.added','success','arrtery',NULL,2,'title:2','title:2',NULL,'Title added · The Glass Parish');
INSERT INTO "event" VALUES(8,1798795435,'source.feed','success','arrtery',NULL,NULL,'connection:4','run:RnrsMe41kveVJBCd',216,'Check new releases · connection #4');
INSERT INTO "event" VALUES(9,1798795435,'source.feed','success','arrtery',NULL,NULL,'connection:3','run:WfFspvZXzEQpyC7U',771,'Check new releases · connection #3');
INSERT INTO "event" VALUES(10,1798795437,'subtitle.added','success','arrtery',NULL,1,'file:1','file:1',NULL,'Subtitles added · Copperwing');
INSERT INTO "event" VALUES(11,1798795437,'subtitle.added','success','arrtery',NULL,2,'file:2','file:2',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(12,1798795437,'subtitle.added','success','arrtery',NULL,2,'file:3','file:3',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(13,1798795437,'subtitle.added','success','arrtery',NULL,2,'file:4','file:4',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(14,1798795438,'subtitle.added','success','arrtery',NULL,2,'file:5','file:5',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(15,1798795438,'subtitle.added','success','arrtery',NULL,2,'file:6','file:6',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(16,1798795438,'subtitle.added','success','arrtery',NULL,2,'file:7','file:7',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(17,1798795438,'subtitle.added','success','arrtery',NULL,2,'file:8','file:8',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(18,1798795438,'subtitle.added','success','arrtery',NULL,2,'file:9','file:9',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(19,1798795438,'subtitle.added','success','arrtery',NULL,2,'file:10','file:10',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(20,1798795439,'subtitle.added','success','arrtery',NULL,2,'file:11','file:11',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(21,1798795439,'subtitle.added','success','arrtery',NULL,2,'file:12','file:12',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(22,1798795439,'subtitle.added','success','arrtery',NULL,2,'file:13','file:13',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(23,1798795439,'library.added','success','arrtery',NULL,3,'title:3','title:3',NULL,'Title added · The Moth Department');
INSERT INTO "event" VALUES(24,1798795439,'request.created','pending','arrtery',NULL,3,'request:1','request:1',NULL,'Approval needed · The Moth Department');
INSERT INTO "event" VALUES(25,1798795439,'library.added','success','arrtery',NULL,4,'title:4','title:4',NULL,'Title added · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(26,1798795439,'request.created','pending','arrtery',NULL,4,'request:2','request:2',NULL,'Approval needed · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(27,1798795439,'request.approved','success','arrtery',NULL,4,'request:2','request:2',NULL,'Request approved · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(28,1798795439,'source.search','success','arrtery',NULL,4,'search:4','run:wJgwEw7--U_Xo4TO',22,'Search for releases · connection #3 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(29,1798795439,'subtitle.added','success','arrtery',NULL,2,'file:14','file:14',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(30,1798795439,'source.search','success','arrtery',NULL,4,'search:4','run:j6rAYdCMmzHm5oMk',193,'Search for releases · connection #4 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(31,1798795439,'subtitle.added','success','arrtery',NULL,2,'file:15','file:15',NULL,'Subtitles added · The Glass Parish');
INSERT INTO "event" VALUES(32,1798795439,'source.fetch','success','arrtery',NULL,NULL,'connection:3','run:Id7ID83CgGjypRfK',114,'Fetch release · connection #3');
INSERT INTO "event" VALUES(33,1798795439,'download.submit','success','arrtery',NULL,4,'download:1','run:EVJAcFFaGmFvr97O',5,'Send to downloader · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(34,1798795439,'download.queued','success','arrtery',NULL,4,'download:1','download:1',NULL,'Queued with downloader · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(35,1798795440,'download.files','success','arrtery',NULL,4,'download:1','run:1JhoKK712kUkOq4O',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(36,1798795440,'download.files','success','arrtery',NULL,4,'download:1','run:Gr-p4BLFsJXe56cg',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(37,1798795441,'download.files','success','arrtery',NULL,4,'download:1','run:yK6qtV3QuylYlKXG',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(38,1798795443,'download.files','success','arrtery',NULL,4,'download:1','run:bPjh4Hge1ezdxAAz',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(39,1798795443,'download.files','success','arrtery',NULL,4,'download:1','run:vsvA1MYz0iDHwq0I',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(40,1798795444,'download.files','success','arrtery',NULL,4,'download:1','run:Mdy2h1Zmb19QsUlf',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(41,1798795444,'download.files','success','arrtery',NULL,4,'download:1','run:rIoedzlKRzWRMGXr',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(42,1798795445,'download.files','success','arrtery',NULL,4,'download:1','run:O5dT6qwmKzF6uMgw',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(43,1798795445,'download.files','success','arrtery',NULL,4,'download:1','run:X2kt1Xgj2TtYJbZ1',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(44,1798795446,'download.files','success','arrtery',NULL,4,'download:1','run:nS80TBB3a5YeCVoP',0,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(45,1798795446,'download.files','success','arrtery',NULL,4,'download:1','run:lwn5s69sSRc6hlMW',1,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(46,1798795446,'import.completed','success','arrtery',NULL,4,'download:1','download:1',NULL,'Download imported · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(47,1798795446,'download.completed','success','arrtery',NULL,4,'download:1','download:1',NULL,'Download completed · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(48,1798795447,'download.files','success','arrtery',NULL,4,'download:1','run:RMfRJSMzI-LBkkKY',2,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(49,1798795447,'download.files','success','arrtery',NULL,4,'download:1','run:CO6yCUbir3kNQKEN',1,'List downloaded files · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(50,1798795447,'download.drop','success','arrtery',NULL,4,'download:1','run:2LG32-HMHORmsftO',3,'Remove from downloader · connection #5 · Grandmother Versus the Moon');
INSERT INTO "event" VALUES(51,1798795507,'scan.started','started','arrtery',NULL,NULL,'scan:films','scan:films:1798795507',NULL,'Scan started · films');
INSERT INTO "event" VALUES(52,1798795507,'scan.started','started','arrtery',NULL,NULL,'scan:tv','scan:tv:1798795507',NULL,'Scan started · shows');
INSERT INTO "event" VALUES(53,1798795507,'scan.completed','success','arrtery',NULL,NULL,'scan:films','scan:films:1798795507',12,'Scan completed · films');
INSERT INTO "event" VALUES(54,1798795507,'scan.completed','success','arrtery',NULL,NULL,'scan:tv','scan:tv:1798795507',21,'Scan completed · shows');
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
        drawn INTEGER NOT NULL DEFAULT 0,       -- it is animated
        PRIMARY KEY (title, catalogue)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "facts" VALUES(1,'','Copperwing',2025,'copperwing','copperwing','','','','',0,'',0,0,1798795434,0,0);
INSERT INTO "facts" VALUES(1,'tmdb','Copperwing',2025,'copperwing','copperwing','A clockmaker''s apprentice repairs a bird that was never alive, and it asks for wages.','https://image.tmdb.org/t/p/w500/copperwing.jpg','en','US',118,'2025-11-29',0,0,1798795434,1803679716,0);
INSERT INTO "facts" VALUES(2,'','The Glass Parish',2021,'the glass parish','glass parish','','','','',0,'',0,0,1798795434,0,0);
INSERT INTO "facts" VALUES(2,'tvmaze','The Glass Parish',2021,'the glass parish','glass parish','The American version. There are more windows, and more people behind them.','https://static.tvmaze.com/uploads/images/original_untouched/6/glass-parish-2021.jpg','en','US',51,'',0,1,1798795434,1799389993,0);
INSERT INTO "facts" VALUES(3,'','The Moth Department',2025,'the moth department','moth department','','','','',0,'',0,0,1798795439,0,0);
INSERT INTO "facts" VALUES(3,'tvmaze','The Moth Department',2025,'the moth department','moth department','A night-shift police unit handles the cases that only come out when the lights are on.','https://static.tvmaze.com/uploads/images/original_untouched/10/moth-department.jpg','en','',49,'',0,0,1798795439,1798882300,0);
INSERT INTO "facts" VALUES(4,'','Grandmother Versus the Moon',2024,'grandmother versus the moon','grandmother versus the moon','','','','',0,'',0,0,1798795439,0,0);
INSERT INTO "facts" VALUES(4,'tmdb','Grandmother Versus the Moon',2024,'grandmother versus the moon','grandmother versus the moon','The tides have been rude lately. Nan has written a letter.','https://image.tmdb.org/t/p/w500/grandmother-moon.jpg','en','US',92,'2024-10-13',0,0,1798795439,1803771921,0);
CREATE TABLE facts_retry(                         -- a catalogue did not answer about this one
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        at INTEGER NOT NULL
    ) STRICT;
CREATE TABLE file(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        root TEXT NOT NULL,
        path TEXT NOT NULL,                     -- as the disk spells it
        bytes INTEGER NOT NULL,
        stamp TEXT NOT NULL DEFAULT '',
        resolution TEXT,
        length_ms INTEGER NOT NULL DEFAULT 0,
        credits_ms INTEGER NOT NULL DEFAULT 0,
        post TEXT NOT NULL DEFAULT '',
        crew TEXT NOT NULL DEFAULT '',          -- who made it
        repack INTEGER NOT NULL DEFAULT 0,
        brought_by INTEGER,                     -- a download. It stays when the download is forgotten
        added INTEGER NOT NULL,
        absent_since INTEGER,                   -- it was not seen the last time, and since then
        absent_looks INTEGER NOT NULL DEFAULT 0,
        UNIQUE (root, path)
    ) STRICT;
INSERT INTO "file" VALUES(1,1,'films','Copperwing (2025)/Copperwing (2025) 1080p.mkv',200000,'16777233/131361034/200000/1798795432411775038/1798795432411775038','1080p',7080000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(2,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E01 - Pilot.mkv',200000,'16777233/131361038/200000/1798795432417963015/1798795432417963015','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(3,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E02 - The Ninth Chimney.mkv',200000,'16777233/131361039/200000/1798795432421661068/1798795432421661068','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(4,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E03 - The Patient Compass.mkv',200000,'16777233/131361041/200000/1798795432422296029/1798795432422296029','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(5,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E04 - The Salted Orchard.mkv',200000,'16777233/131361042/200000/1798795432425655456/1798795432425655456','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(6,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E05 - The Reluctant Inheritance.mkv',200000,'16777233/131361043/200000/1798795432426348124/1798795432426348124','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(7,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E06 - The Quiet Compass.mkv',200000,'16777233/131361044/200000/1798795432430680554/1798795432430680554','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(8,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E07 - The Second Ferry.mkv',200000,'16777233/131361045/200000/1798795432431296764/1798795432431296764','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(9,2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E08 - The Counterfeit Harvest.mkv',200000,'16777233/131361046/200000/1798795432431879349/1798795432431879349','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(10,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E01 - The Upside-Down Staircase.mkv',200000,'16777233/131361048/200000/1798795432432489393/1798795432432489393','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(11,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E02 - The Second Anchor.mkv',200000,'16777233/131361049/200000/1798795432433036895/1798795432433036895','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(12,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E03 - The Upside-Down Teaspoon.mkv',200000,'16777233/131361050/200000/1798795432433548355/1798795432433548355','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(13,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E04 - The Reluctant Anchor.mkv',200000,'16777233/131361051/200000/1798795432434050690/1798795432434050690','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(14,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E05 - The Counterfeit Piano.mkv',200000,'16777233/131361052/200000/1798795432434646275/1798795432434646275','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(15,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E06 - The Late Harvest.mkv',200000,'16777233/131361053/200000/1798795432435164610/1798795432435164610','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(16,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E07 - The Crooked Inheritance.mkv',200000,'16777233/131361054/200000/1798795432435665361/1798795432435665361','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(17,2,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E08 - The Crooked Harvest.mkv',200000,'16777233/131361055/200000/1798795432436159238/1798795432436159238','1080p',3060000,0,'','',0,NULL,1798795434,NULL,0);
INSERT INTO "file" VALUES(18,4,'films','Grandmother Versus the Moon (2024)/Grandmother Versus the Moon (2024) - 1080p.mkv',4938954407,'16777233/131361139/4938954407/1798795444879733628/1798795446989767706','1080p',5520000,0,'Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR','HARBR',1,1,1798795446,NULL,0);
CREATE TABLE file_unit(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,                    -- the first, the second
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (file, at)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "file_unit" VALUES(1,0,1);
INSERT INTO "file_unit" VALUES(2,0,2);
INSERT INTO "file_unit" VALUES(3,0,3);
INSERT INTO "file_unit" VALUES(4,0,4);
INSERT INTO "file_unit" VALUES(5,0,5);
INSERT INTO "file_unit" VALUES(6,0,6);
INSERT INTO "file_unit" VALUES(7,0,7);
INSERT INTO "file_unit" VALUES(8,0,8);
INSERT INTO "file_unit" VALUES(9,0,9);
INSERT INTO "file_unit" VALUES(10,0,10);
INSERT INTO "file_unit" VALUES(11,0,11);
INSERT INTO "file_unit" VALUES(12,0,12);
INSERT INTO "file_unit" VALUES(13,0,13);
INSERT INTO "file_unit" VALUES(14,0,14);
INSERT INTO "file_unit" VALUES(15,0,15);
INSERT INTO "file_unit" VALUES(16,0,16);
INSERT INTO "file_unit" VALUES(17,0,17);
INSERT INTO "file_unit" VALUES(18,0,18);
CREATE TABLE filing(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        download INTEGER NOT NULL REFERENCES download(id) ON DELETE CASCADE,
        payload TEXT NOT NULL,
        to_root TEXT NOT NULL,
        to_path TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        rest TEXT NOT NULL                      -- see FilingDoc
    ) STRICT;
INSERT INTO "filing" VALUES(1,1,'Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR.[e575a1a8d1-1]','films','Grandmother Versus the Moon (2024)/Grandmother Versus the Moon (2024) - 1080p.mkv',1,'{"from":{"root":"machine","path":"private/var/folders/nt/6h1j25g57sgbzxsk0sf5495m0000gn/T/.bt-2fst5s5xzp0vy/arrtery-e2e-1c4fc27fb4/mock/downloads/complete/arrtery/Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR.[e575a1a8d1-1]/Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR.mkv"},"bytes":4938954407,"may_move":true,"file":{"id":0,"title":4,"units":[18],"place":{"root":"films","path":"Grandmother Versus the Moon (2024)/Grandmother Versus the Moon (2024) - 1080p.mkv"},"bytes":4938954407,"stamp":"16777233/131361139/4938954407/1798795444879733628/1798795446989767706","resolution":"1080p","length_ms":5520000,"credits_ms":0,"post":"Grandmother.Versus.the.Moon.2024.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR","crew":"HARBR","repack":1,"download":1,"added":1798795446,"absent":null},"captions":null,"of":"","replaces":[],"probe":{"length_ms":5520000,"width":1920,"height":1080,"credits_ms":0,"codec":"h264","light":"","rate":24000,"tracks":[{"language":"en","kind":"sound","for_sdh":false,"foreign_only":false,"pictures":false}]}}');
CREATE TABLE folder_answer(
        root TEXT NOT NULL,
        folder TEXT NOT NULL,
        name TEXT NOT NULL,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,
        PRIMARY KEY (root, folder, name)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE ident(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        key TEXT NOT NULL,                      -- 'tmdb', 'tvmaze', 'tvdb', 'imdb'
        value TEXT NOT NULL,
        PRIMARY KEY (title, catalogue, key, value)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "ident" VALUES(4,'','imdb','tt99000013');
INSERT INTO "ident" VALUES(4,'tmdb','imdb','tt99000013');
INSERT INTO "ident" VALUES(1,'tmdb','imdb','tt99000016');
INSERT INTO "ident" VALUES(2,'','imdb','tt99500006');
INSERT INTO "ident" VALUES(2,'tmdb','imdb','tt99500006');
INSERT INTO "ident" VALUES(2,'tvmaze','imdb','tt99500006');
INSERT INTO "ident" VALUES(3,'','imdb','tt99500010');
INSERT INTO "ident" VALUES(3,'tmdb','imdb','tt99500010');
INSERT INTO "ident" VALUES(3,'tvmaze','imdb','tt99500010');
INSERT INTO "ident" VALUES(4,'','tmdb','9000013');
INSERT INTO "ident" VALUES(4,'tmdb','tmdb','9000013');
INSERT INTO "ident" VALUES(1,'','tmdb','9000016');
INSERT INTO "ident" VALUES(1,'tmdb','tmdb','9000016');
INSERT INTO "ident" VALUES(2,'tmdb','tmdb','9500006');
INSERT INTO "ident" VALUES(3,'','tmdb','9500010');
INSERT INTO "ident" VALUES(3,'tmdb','tmdb','9500010');
INSERT INTO "ident" VALUES(2,'','tvdb','8900006');
INSERT INTO "ident" VALUES(2,'tmdb','tvdb','8900006');
INSERT INTO "ident" VALUES(2,'tvmaze','tvdb','8900006');
INSERT INTO "ident" VALUES(3,'','tvdb','8900010');
INSERT INTO "ident" VALUES(3,'tmdb','tvdb','8900010');
INSERT INTO "ident" VALUES(3,'tvmaze','tvdb','8900010');
INSERT INTO "ident" VALUES(4,'','tvdb','8900013');
INSERT INTO "ident" VALUES(2,'','tvmaze','900006');
INSERT INTO "ident" VALUES(2,'tvmaze','tvmaze','900006');
INSERT INTO "ident" VALUES(3,'tvmaze','tvmaze','900010');
CREATE TABLE ignored_video(root TEXT NOT NULL, path TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (root, path)) STRICT, WITHOUT ROWID;
CREATE TABLE music_album(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        artist INTEGER NOT NULL REFERENCES music_artist(id) ON DELETE CASCADE,
        mbid TEXT UNIQUE,                       -- release group, independent of edition
        title TEXT NOT NULL,
        words TEXT NOT NULL,
        kind TEXT NOT NULL,
        released TEXT NOT NULL,
        wanted INTEGER,                         -- NULL follows the artist, 1 requested, 0 skipped
        reported INTEGER NOT NULL DEFAULT 0,    -- tracks reported on import, separate from files seen here
        expected INTEGER NOT NULL DEFAULT 0,
        single INTEGER NOT NULL DEFAULT 0,      -- primary type, even when kind names a live performance or remix
        due INTEGER NOT NULL DEFAULT 0,
        tries INTEGER NOT NULL DEFAULT 0,
        said TEXT NOT NULL DEFAULT ''
    ) STRICT;
INSERT INTO "music_album" VALUES(1,1,'fc81d1ab-bb1e-4e22-be09-58d5c1290668','Red Umbrellas','red umbrellas','Album','2020-01-02',NULL,0,0,0,0,0,'');
CREATE TABLE music_ambiguous(mbid TEXT PRIMARY KEY) STRICT, WITHOUT ROWID;
CREATE TABLE music_artist(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mbid TEXT UNIQUE,                       -- NULL when known only from a directory
        name TEXT NOT NULL,
        detail TEXT NOT NULL,
        words TEXT NOT NULL,
        follow_from TEXT NOT NULL DEFAULT '',   -- first day to request new albums, or '' for none
        refresh INTEGER NOT NULL DEFAULT 0,
        page INTEGER NOT NULL DEFAULT 0,
        problem TEXT NOT NULL DEFAULT ''
    ) STRICT;
INSERT INTO "music_artist" VALUES(1,'59a82d01-4d8a-4d79-90c8-ac4bd5712ed8','Summer Parade','Dream pop duo from Geelong · Group · AU','summer parade','',1798881834,0,'');
CREATE TABLE music_client(
        key_id INTEGER PRIMARY KEY REFERENCES api_key(id) ON DELETE CASCADE
    ) STRICT;
CREATE TABLE music_file(
        path TEXT PRIMARY KEY,
        album INTEGER REFERENCES music_album(id) ON DELETE CASCADE,
        song INTEGER REFERENCES music_song(id) ON DELETE CASCADE, -- filed for just this recording
        words TEXT NOT NULL,
        recording TEXT NOT NULL,                -- recording id when known
        stamp TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        CHECK (album IS NOT NULL OR song IS NOT NULL OR recording <> '')
    ) STRICT, WITHOUT ROWID;
CREATE TABLE music_rejection(
        album INTEGER REFERENCES music_album(id) ON DELETE CASCADE,
        song INTEGER REFERENCES music_song(id) ON DELETE CASCADE,
        prints TEXT NOT NULL,
        how TEXT NOT NULL,
        at INTEGER NOT NULL,
        CHECK ((album IS NULL) <> (song IS NULL))
    ) STRICT;
CREATE TABLE music_settings(
        id INTEGER PRIMARY KEY CHECK (id = 1),
        enabled INTEGER NOT NULL,
        path TEXT NOT NULL,
        mark TEXT NOT NULL DEFAULT '',
        scanned INTEGER NOT NULL DEFAULT 0,
        problem TEXT NOT NULL DEFAULT ''
    ) STRICT;
INSERT INTO "music_settings" VALUES(1,1,'','',0,'');
CREATE TABLE music_song(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        artist INTEGER NOT NULL REFERENCES music_artist(id) ON DELETE CASCADE,
        album INTEGER REFERENCES music_album(id) ON DELETE SET NULL,
        mbid TEXT NOT NULL UNIQUE,              -- one recording across all its releases
        title TEXT NOT NULL,
        words TEXT NOT NULL,
        version TEXT NOT NULL,                  -- title with disambiguation, for untagged tracks
        detail TEXT NOT NULL,
        length_ms INTEGER NOT NULL,
        released TEXT NOT NULL,
        wanted INTEGER NOT NULL,
        due INTEGER NOT NULL DEFAULT 0,
        tries INTEGER NOT NULL DEFAULT 0,
        said TEXT NOT NULL DEFAULT ''
    ) STRICT;
INSERT INTO "music_song" VALUES(1,1,1,'7c560b48-464c-4043-bba4-f614ed804b4f','High Street','high street','high street','',181900,'2020-01-02',1,0,0,'');
CREATE TABLE name_answer(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        units TEXT NOT NULL,                    -- []: it is nothing of this title
        at INTEGER NOT NULL,
        PRIMARY KEY (title, name)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE news(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        what TEXT NOT NULL,
        said TEXT NOT NULL,
        title INTEGER,                          -- it may be gone, and the news stays
        units TEXT NOT NULL DEFAULT '[]'
    ) STRICT;
INSERT INTO "news" VALUES(1,1798795434,'filed','Library read: 17 videos',NULL,'[]');
INSERT INTO "news" VALUES(2,1798795439,'asked','imke.osei requested The Moth Department',3,'[]');
INSERT INTO "news" VALUES(3,1798795439,'asked','teodorv requested Grandmother Versus the Moon',4,'[]');
INSERT INTO "news" VALUES(4,1798795439,'approved','You approved Grandmother Versus the Moon',4,'[]');
INSERT INTO "news" VALUES(5,1798795439,'ordered','Grandmother Versus the Moon: download queued',4,'[18]');
INSERT INTO "news" VALUES(6,1798795446,'filed','Grandmother Versus the Moon: ready to watch',4,'[18]');
CREATE TABLE notice(
        id INTEGER PRIMARY KEY REFERENCES event(id) ON DELETE CASCADE,
        key TEXT NOT NULL UNIQUE,
        topic TEXT NOT NULL CHECK (topic IN ('needs', 'asked', 'ready')),
        what TEXT NOT NULL,
        part TEXT NOT NULL DEFAULT '',
        who TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL,
        -- Of what is ready: 'first' or 'all' of something larger. Of what is wrong: 'word' when nobody has to do anything.
        extent TEXT NOT NULL DEFAULT '',
        place TEXT NOT NULL DEFAULT ''          -- where in the app it is, for the link in a message
    ) STRICT;
INSERT INTO "notice" VALUES(24,'request 1','asked','The Moth Department','','imke.osei',1798795439,'','requests');
INSERT INTO "notice" VALUES(26,'request 2','asked','Grandmother Versus the Moon','','teodorv',1798795439,'','requests');
CREATE TABLE number(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        by TEXT NOT NULL CHECK (by IN ('aired', 'absolute', 'scene')),
        season INTEGER NOT NULL,
        episode INTEGER NOT NULL,
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (title, catalogue, by, season, episode)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "number" VALUES(2,'','aired',1,1,2);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,1,2);
INSERT INTO "number" VALUES(2,'','aired',1,2,3);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,2,3);
INSERT INTO "number" VALUES(2,'','aired',1,3,4);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,3,4);
INSERT INTO "number" VALUES(2,'','aired',1,4,5);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,4,5);
INSERT INTO "number" VALUES(2,'','aired',1,5,6);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,5,6);
INSERT INTO "number" VALUES(2,'','aired',1,6,7);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,6,7);
INSERT INTO "number" VALUES(2,'','aired',1,7,8);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,7,8);
INSERT INTO "number" VALUES(2,'','aired',1,8,9);
INSERT INTO "number" VALUES(2,'tvmaze','aired',1,8,9);
INSERT INTO "number" VALUES(2,'','aired',2,1,10);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,1,10);
INSERT INTO "number" VALUES(2,'','aired',2,2,11);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,2,11);
INSERT INTO "number" VALUES(2,'','aired',2,3,12);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,3,12);
INSERT INTO "number" VALUES(2,'','aired',2,4,13);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,4,13);
INSERT INTO "number" VALUES(2,'','aired',2,5,14);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,5,14);
INSERT INTO "number" VALUES(2,'','aired',2,6,15);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,6,15);
INSERT INTO "number" VALUES(2,'','aired',2,7,16);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,7,16);
INSERT INTO "number" VALUES(2,'','aired',2,8,17);
INSERT INTO "number" VALUES(2,'tvmaze','aired',2,8,17);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,1,19);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,2,20);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,3,21);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,4,22);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,5,23);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,6,24);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,7,25);
INSERT INTO "number" VALUES(3,'tvmaze','aired',1,8,26);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,1,27);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,2,28);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,3,29);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,4,30);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,5,31);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,6,32);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,7,33);
INSERT INTO "number" VALUES(3,'tvmaze','aired',2,8,34);
CREATE TABLE numbering_rule(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        crew TEXT NOT NULL,
        how TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (title, crew)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE owner(
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL,
        password TEXT NOT NULL,
        made INTEGER NOT NULL
    ) STRICT;
INSERT INTO "owner" VALUES(1,'rowan','$argon2id$v=19$m=1024,t=1,p=1$Jmr+KtIrbqpKNAOIPRdqoQ$8fC1GhY9qnS0BNsjQk9fi18E6oNQfimDgIU/XQvuuRY',1798795432);
CREATE TABLE path_mapping(
        server INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        root TEXT NOT NULL,
        ours TEXT NOT NULL,
        theirs TEXT NOT NULL,
        PRIMARY KEY (server, root)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "path_mapping" VALUES(8,'films','/srv/arrtery/mock/media/films','/srv/arrtery/mock/media/films');
INSERT INTO "path_mapping" VALUES(8,'tv','/srv/arrtery/mock/media/tv','/srv/arrtery/mock/media/tv');
INSERT INTO "path_mapping" VALUES(9,'films','/srv/arrtery/mock/media/films','/srv/arrtery/mock/media/films');
INSERT INTO "path_mapping" VALUES(9,'tv','/srv/arrtery/mock/media/tv','/srv/arrtery/mock/media/tv');
CREATE TABLE payload(
        download INTEGER PRIMARY KEY REFERENCES download(id) ON DELETE CASCADE,
        body BLOB NOT NULL,
        rest TEXT NOT NULL
    ) STRICT;
CREATE TABLE pick(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        units TEXT NOT NULL,
        source INTEGER NOT NULL,
        offer TEXT NOT NULL,                    -- see OfferDoc
        at INTEGER NOT NULL,
        instead TEXT NOT NULL DEFAULT '[]',     -- the files it would take the place of, as they were when it was picked: see OldDoc
        -- One that cannot be had just now waits, and says for what.
        tries INTEGER NOT NULL DEFAULT 0,
        next INTEGER NOT NULL DEFAULT 0,
        said TEXT NOT NULL DEFAULT ''
    ) STRICT;
CREATE TABLE place_changed(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        gone INTEGER NOT NULL,
        at INTEGER NOT NULL,
        UNIQUE (root, path)
    ) STRICT;
INSERT INTO "place_changed" VALUES(1,'films','Copperwing (2025)/Copperwing (2025) 1080p.mkv',0,1798795437);
INSERT INTO "place_changed" VALUES(2,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E01 - Pilot.mkv',0,1798795437);
INSERT INTO "place_changed" VALUES(3,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E02 - The Ninth Chimney.mkv',0,1798795437);
INSERT INTO "place_changed" VALUES(4,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E03 - The Patient Compass.mkv',0,1798795437);
INSERT INTO "place_changed" VALUES(5,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E04 - The Salted Orchard.mkv',0,1798795438);
INSERT INTO "place_changed" VALUES(6,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E05 - The Reluctant Inheritance.mkv',0,1798795438);
INSERT INTO "place_changed" VALUES(7,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E06 - The Quiet Compass.mkv',0,1798795438);
INSERT INTO "place_changed" VALUES(8,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E07 - The Second Ferry.mkv',0,1798795438);
INSERT INTO "place_changed" VALUES(9,'tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E08 - The Counterfeit Harvest.mkv',0,1798795438);
INSERT INTO "place_changed" VALUES(10,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E01 - The Upside-Down Staircase.mkv',0,1798795438);
INSERT INTO "place_changed" VALUES(11,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E02 - The Second Anchor.mkv',0,1798795439);
INSERT INTO "place_changed" VALUES(12,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E03 - The Upside-Down Teaspoon.mkv',0,1798795439);
INSERT INTO "place_changed" VALUES(13,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E04 - The Reluctant Anchor.mkv',0,1798795439);
INSERT INTO "place_changed" VALUES(14,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E05 - The Counterfeit Piano.mkv',0,1798795439);
INSERT INTO "place_changed" VALUES(15,'tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E06 - The Late Harvest.mkv',0,1798795439);
INSERT INTO "place_changed" VALUES(16,'films','Grandmother Versus the Moon (2024)/Grandmother Versus the Moon (2024) - 1080p.mkv',0,1798795446);
CREATE TABLE placed_subtitle(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file INTEGER NOT NULL,
        units TEXT NOT NULL,
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        print TEXT NOT NULL,                    -- of what was written. Anything else there is somebody else's
        language TEXT NOT NULL,
        foreign_only INTEGER NOT NULL,
        for_sdh INTEGER NOT NULL,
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
INSERT INTO "placed_subtitle" VALUES(1,1,'[1]','films','Copperwing (2025)/Copperwing (2025) 1080p.en.srt','15670-50330c4db56d0a4496de34eee205759b','en',0,0,7,'900001690','Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-HARBR','Copperwing (2025)/Copperwing (2025) 1080p.mkv',200000,7080000,1798795437,1);
INSERT INTO "placed_subtitle" VALUES(2,2,'[2]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E01 - Pilot.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600090','The.Glass.Parish.2021.S01E01.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E01 - Pilot.mkv',200000,3060000,1798795437,1);
INSERT INTO "placed_subtitle" VALUES(3,3,'[3]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E02 - The Ninth Chimney.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600190','The.Glass.Parish.2021.S01E02.The.Ninth.Chimney.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E02 - The Ninth Chimney.mkv',200000,3060000,1798795437,1);
INSERT INTO "placed_subtitle" VALUES(4,4,'[4]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E03 - The Patient Compass.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600290','The.Glass.Parish.2021.S01E03.The.Patient.Compass.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E03 - The Patient Compass.mkv',200000,3060000,1798795437,1);
INSERT INTO "placed_subtitle" VALUES(5,5,'[5]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E04 - The Salted Orchard.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600390','The.Glass.Parish.2021.S01E04.The.Salted.Orchard.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E04 - The Salted Orchard.mkv',200000,3060000,1798795438,1);
INSERT INTO "placed_subtitle" VALUES(6,6,'[6]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E05 - The Reluctant Inheritance.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600490','The.Glass.Parish.2021.S01E05.The.Reluctant.Inheritance.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E05 - The Reluctant Inheritance.mkv',200000,3060000,1798795438,1);
INSERT INTO "placed_subtitle" VALUES(7,7,'[7]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E06 - The Quiet Compass.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600590','The.Glass.Parish.2021.S01E06.The.Quiet.Compass.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E06 - The Quiet Compass.mkv',200000,3060000,1798795438,1);
INSERT INTO "placed_subtitle" VALUES(8,8,'[8]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E07 - The Second Ferry.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600690','The.Glass.Parish.2021.S01E07.The.Second.Ferry.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E07 - The Second Ferry.mkv',200000,3060000,1798795438,1);
INSERT INTO "placed_subtitle" VALUES(9,9,'[9]','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E08 - The Counterfeit Harvest.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600790','The.Glass.Parish.2021.S01E08.The.Counterfeit.Harvest.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 01/The Glass Parish - S01E08 - The Counterfeit Harvest.mkv',200000,3060000,1798795438,1);
INSERT INTO "placed_subtitle" VALUES(10,10,'[10]','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E01 - The Upside-Down Staircase.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600890','The.Glass.Parish.2021.S02E01.The.Upside-Down.Staircase.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 02/The Glass Parish - S02E01 - The Upside-Down Staircase.mkv',200000,3060000,1798795438,1);
INSERT INTO "placed_subtitle" VALUES(11,11,'[11]','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E02 - The Second Anchor.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900600990','The.Glass.Parish.2021.S02E02.The.Second.Anchor.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 02/The Glass Parish - S02E02 - The Second Anchor.mkv',200000,3060000,1798795439,1);
INSERT INTO "placed_subtitle" VALUES(12,12,'[12]','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E03 - The Upside-Down Teaspoon.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900601090','The.Glass.Parish.2021.S02E03.The.Upside-Down.Teaspoon.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 02/The Glass Parish - S02E03 - The Upside-Down Teaspoon.mkv',200000,3060000,1798795439,1);
INSERT INTO "placed_subtitle" VALUES(13,13,'[13]','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E04 - The Reluctant Anchor.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900601190','The.Glass.Parish.2021.S02E04.The.Reluctant.Anchor.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 02/The Glass Parish - S02E04 - The Reluctant Anchor.mkv',200000,3060000,1798795439,1);
INSERT INTO "placed_subtitle" VALUES(14,14,'[14]','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E05 - The Counterfeit Piano.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900601290','The.Glass.Parish.2021.S02E05.The.Counterfeit.Piano.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 02/The Glass Parish - S02E05 - The Counterfeit Piano.mkv',200000,3060000,1798795439,1);
INSERT INTO "placed_subtitle" VALUES(15,15,'[15]','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E06 - The Late Harvest.en.srt','6770-53a4c4ec6b9914aa2700a299b50e278a','en',0,0,7,'900601390','The.Glass.Parish.2021.S02E06.The.Late.Harvest.1080p.WEB-DL.DDP5.1.H.264-HARBR','The Glass Parish (2021)/Season 02/The Glass Parish - S02E06 - The Late Harvest.mkv',200000,3060000,1798795439,1);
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
        captions TEXT NOT NULL,
        finished INTEGER NOT NULL DEFAULT 0     -- 1: the media server says that they saw it to the end, wherever arrtery was then
    ) STRICT;
INSERT INTO "play" VALUES(1,8,'1','40000002','imke.osei',1,'{"kind":"film","title":"Copperwing","year":2025,"ids":[{"key":"imdb","value":"tt99000016"},{"key":"tmdb","value":"9000016"},{"key":"tvdb","value":"8900016"}],"season":null,"episode":null,"episode_title":"","place":null,"key":"1001"}',1790884800,1790884800,0,0,0,0,0,0,0,'direct','direct','',0,'','',0,'',1);
CREATE TABLE poster(
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        address TEXT NOT NULL,                  -- where it was fetched from
        file TEXT NOT NULL DEFAULT '',          -- its name in the posters folder. '': it could not be had
        kind TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL
    ) STRICT;
INSERT INTO "poster" VALUES(1,'tmdb','https://image.tmdb.org/t/p/w500/copperwing.jpg','1-ab79b26e.jpg','image/jpeg',1798795434);
INSERT INTO "poster" VALUES(2,'tvmaze','https://static.tvmaze.com/uploads/images/original_untouched/6/glass-parish-2021.jpg','2-f114fa68.jpg','image/jpeg',1798795434);
INSERT INTO "poster" VALUES(3,'tvmaze','https://static.tvmaze.com/uploads/images/original_untouched/10/moth-department.jpg','3-36e4dd98.jpg','image/jpeg',1798795439);
INSERT INTO "poster" VALUES(4,'tmdb','https://image.tmdb.org/t/p/w500/grandmother-moon.jpg','4-a63c7e20.jpg','image/jpeg',1798795439);
CREATE TABLE rejected_length(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        units TEXT NOT NULL,
        post TEXT NOT NULL,
        length_ms INTEGER NOT NULL,
        PRIMARY KEY (title, units, post)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE rejected_post(
        id INTEGER PRIMARY KEY,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        downloader INTEGER,
        season INTEGER,
        crew TEXT NOT NULL,
        how TEXT NOT NULL,
        at INTEGER NOT NULL,
        prints TEXT NOT NULL,
        blocked_by INTEGER REFERENCES release_block(id) ON DELETE SET NULL,
        post TEXT NOT NULL,
        kind TEXT NOT NULL,
        units TEXT NOT NULL,
        filled TEXT NOT NULL
    ) STRICT;
CREATE TABLE rejected_subtitle(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        connection INTEGER NOT NULL,
        key TEXT NOT NULL,
        said TEXT NOT NULL,
        PRIMARY KEY (file, connection, key)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE release_block(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        post TEXT NOT NULL,
        kind TEXT NOT NULL,
        reason TEXT NOT NULL,
        origin TEXT NOT NULL,
        at INTEGER,
        site TEXT NOT NULL
    ) STRICT;
CREATE TABLE release_mark(
        title INTEGER NOT NULL,
        mark TEXT NOT NULL,
        block INTEGER NOT NULL REFERENCES release_block(id) ON DELETE CASCADE,
        PRIMARY KEY (title, mark)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE removed_video(
        file INTEGER PRIMARY KEY,
        root TEXT NOT NULL,
        top TEXT NOT NULL,
        mark TEXT NOT NULL,
        revision INTEGER NOT NULL,
        original TEXT NOT NULL,
        stamp TEXT NOT NULL,
        replacement INTEGER NOT NULL,          -- 0 for an explicit move
        moved INTEGER NOT NULL DEFAULT 0,
        due INTEGER NOT NULL DEFAULT 0,
        retry INTEGER NOT NULL DEFAULT 0,
        trouble TEXT NOT NULL DEFAULT ''
    ) STRICT;
CREATE TABLE replace_request(unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE, at INTEGER NOT NULL) STRICT;
CREATE TABLE request(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        who INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        part TEXT NOT NULL CHECK (part IN ('all', 'new', 'season', 'one')),
        season INTEGER,
        unit INTEGER REFERENCES unit(id) ON DELETE CASCADE,
        answer TEXT NOT NULL CHECK (answer IN ('asked', 'approved', 'declined')),
        at INTEGER NOT NULL,
        key TEXT NOT NULL DEFAULT '',
        early INTEGER NOT NULL DEFAULT 0,       -- look for it at once, though it is not out
        back INTEGER NOT NULL DEFAULT 1,        -- 0: it does not bring back what the owner had let go of before
        CHECK ((part = 'season') = (season IS NOT NULL) AND (part = 'one') = (unit IS NOT NULL))
    ) STRICT;
INSERT INTO "request" VALUES(1,3,2,'all',NULL,NULL,'asked',1798795439,'plex.watchlist 184643b7ba395c3e ee1521bb0a23263b68d5b132',0,1);
INSERT INTO "request" VALUES(2,4,3,'all',NULL,NULL,'approved',1798795439,'plex.watchlist dd060c10750cdea8 a303f2b42ba9e8826694e847',0,1);
CREATE TABLE requester(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        trusted INTEGER NOT NULL DEFAULT 0,
        owner INTEGER NOT NULL DEFAULT 0        -- the one who signs in. There is one
    ) STRICT;
INSERT INTO "requester" VALUES(1,'',1,1);
INSERT INTO "requester" VALUES(2,'imke.osei',0,0);
INSERT INTO "requester" VALUES(3,'teodorv',0,0);
CREATE TABLE requester_key(
        connection INTEGER NOT NULL,
        key TEXT NOT NULL,                      -- what that connection calls them
        requester INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (connection, key)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "requester_key" VALUES(8,'40000002',2,'imke.osei');
INSERT INTO "requester_key" VALUES(10,'184643b7ba395c3e',2,'imke.osei');
INSERT INTO "requester_key" VALUES(10,'dd060c10750cdea8',3,'teodorv');
CREATE TABLE retry_override(unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE, at INTEGER NOT NULL) STRICT;
CREATE TABLE root(
        id TEXT PRIMARY KEY,                    -- 'films' or 'tv'
        path TEXT NOT NULL,
        mark TEXT NOT NULL DEFAULT '',          -- what is in the small file we left at its top. '': we never left one
        cleanup_rev INTEGER NOT NULL DEFAULT 0,
        recycle INTEGER NOT NULL DEFAULT 0,
        purge INTEGER NOT NULL DEFAULT 0,
        days INTEGER NOT NULL DEFAULT 30 CHECK (days BETWEEN 1 AND 3650),
        swept INTEGER NOT NULL DEFAULT 0,       -- when it was last gone through to the end
        away TEXT NOT NULL DEFAULT '',          -- why nothing there was believed the last time
        since INTEGER NOT NULL DEFAULT 0,       -- when that began, or ended
        free INTEGER,
        total INTEGER,
        -- The path it had when it was last gone through to the end. Another one now: what is in it was not looked at yet.
        known TEXT NOT NULL DEFAULT '',
        -- When that path was first gone through. What was there by then was there before arrtery, and is not news.
        came INTEGER NOT NULL DEFAULT 0,
        -- A folder or link in it that leads nowhere just now, and behind which something of ours is.
        blind TEXT NOT NULL DEFAULT '',
        odd INTEGER NOT NULL DEFAULT 0,         -- 1: what is in it looks like the other kind
        sure TEXT NOT NULL DEFAULT '',          -- the path of which the owner said that it is right all the same
        again INTEGER NOT NULL DEFAULT 0        -- 1: something in it changed that we did not do
    ) STRICT, WITHOUT ROWID;
INSERT INTO "root" VALUES('films','/srv/arrtery/mock/media/films','e4eb00ea7ae5357c60e1fae7',0,0,0,30,1798795507,'',0,NULL,NULL,'/srv/arrtery/mock/media/films',1798795434,'',0,'',0);
INSERT INTO "root" VALUES('tv','/srv/arrtery/mock/media/tv','e6925d50ab6c040662227a1c',0,0,0,30,1798795507,'',0,NULL,NULL,'/srv/arrtery/mock/media/tv',1798795434,'',0,'',0);
CREATE TABLE root_count(                    -- how many videos were in it, whatever they are
        root TEXT PRIMARY KEY,
        path TEXT NOT NULL,
        videos INTEGER NOT NULL,
        at INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID;
INSERT INTO "root_count" VALUES('films','/srv/arrtery/mock/media/films',1,1798795432);
INSERT INTO "root_count" VALUES('tv','/srv/arrtery/mock/media/tv',16,1798795432);
CREATE TABLE search_record(
        unit INTEGER PRIMARY KEY REFERENCES unit(id) ON DELETE CASCADE,
        looked INTEGER NOT NULL,
        tries INTEGER NOT NULL,
        found INTEGER NOT NULL,
        asks INTEGER NOT NULL,
        said TEXT NOT NULL DEFAULT '',          -- why the best of what was found will not do
        until INTEGER NOT NULL DEFAULT 0,       -- when it will, if nothing better comes
        turn INTEGER NOT NULL DEFAULT 0,        -- something good was found, and waits for room
        -- While arrtery only looks: how large the copy is that it would have ordered, of which `said` speaks. 0: none.
        would INTEGER NOT NULL DEFAULT 0,
        would_source INTEGER REFERENCES connection(id) ON DELETE CASCADE
    ) STRICT;
INSERT INTO "search_record" VALUES(18,0,0,0,0,'',0,0,0,NULL);
CREATE TABLE season_numbering(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        crew TEXT NOT NULL,
        season INTEGER NOT NULL,
        ways TEXT NOT NULL,
        PRIMARY KEY (title, crew, season)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE second_listing(
        title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        asked INTEGER NOT NULL,
        due INTEGER NOT NULL,
        believed INTEGER NOT NULL
    ) STRICT;
INSERT INTO "second_listing" VALUES(2,'tmdb',1798795434,1811755434,1);
INSERT INTO "second_listing" VALUES(3,'tmdb',1798795439,1811755439,1);
CREATE TABLE second_number(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        by TEXT NOT NULL CHECK (by IN ('aired', 'absolute')),
        season INTEGER NOT NULL,
        episode INTEGER NOT NULL,
        unit INTEGER REFERENCES unit(id) ON DELETE SET NULL,    -- NULL: nobody can say which of ours it is, or it is none of them
        name TEXT NOT NULL,
        airs TEXT NOT NULL,
        minutes INTEGER NOT NULL,
        apart INTEGER NOT NULL,                 -- 1: the list in charge does not have it, for certain
        PRIMARY KEY (title, catalogue, by, season, episode)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE server_item(
        server INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        title INTEGER NOT NULL REFERENCES server_title(id) ON DELETE CASCADE,
        season INTEGER,
        episodes TEXT NOT NULL,
        called TEXT NOT NULL,                   -- the episode
        since INTEGER NOT NULL,                 -- when it said so first
        seen INTEGER NOT NULL,                  -- and last
        PRIMARY KEY (server, root, path)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE server_notice(
        server INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        place INTEGER NOT NULL REFERENCES place_changed(id) ON DELETE CASCADE,
        times INTEGER NOT NULL,                 -- how often it was told
        looks INTEGER NOT NULL,                 -- and how often it was asked since
        next INTEGER NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (server, place)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "server_notice" VALUES(8,1,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,2,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,3,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,4,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,5,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,6,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,7,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,8,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,9,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,10,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,11,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,12,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,13,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,14,1,1,0,1);
INSERT INTO "server_notice" VALUES(8,15,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,1,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,2,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,3,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,4,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,5,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,6,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,7,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,8,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,9,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,10,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,11,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,12,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,13,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,14,1,1,0,1);
INSERT INTO "server_notice" VALUES(9,15,1,1,0,1);
CREATE TABLE server_state(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        looked INTEGER NOT NULL DEFAULT 0,
        past INTEGER,                           -- NULL: never
        places INTEGER NOT NULL,
        held INTEGER,                           -- NULL: never
        sought TEXT NOT NULL DEFAULT '',
        sought_at INTEGER NOT NULL DEFAULT 0,
        sought_times INTEGER NOT NULL DEFAULT 0,
        doubted INTEGER NOT NULL DEFAULT 0,
        lost TEXT NOT NULL DEFAULT ''           -- what the owner is told as long as none of its files is one of ours. '': nothing
    ) STRICT;
INSERT INTO "server_state" VALUES(8,1798795507,1798795437,0,1798795438,'tv /srv/arrtery/mock/media/tv
films /srv/arrtery/mock/media/films

',1798795438,1,0,'');
INSERT INTO "server_state" VALUES(9,1798795507,1798795437,0,1798795438,'tv /srv/arrtery/mock/media/tv
films /srv/arrtery/mock/media/films

',1798795438,1,0,'');
CREATE TABLE server_title(
        id INTEGER PRIMARY KEY,
        server INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        name TEXT NOT NULL,
        year INTEGER NOT NULL,                  -- 0: it does not say
        ids TEXT NOT NULL,
        UNIQUE (server, kind, name, year, ids)
    ) STRICT;
CREATE TABLE session(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mark BLOB NOT NULL,
        made INTEGER NOT NULL,
        seen INTEGER NOT NULL
    ) STRICT;
INSERT INTO "session" VALUES(1,X'25A8D768E569C9CD7152BE4F0A9794A04138718B96B3E51367F28DD9CA80E2D2',1798795432,1798795432);
CREATE TABLE setting(name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO "setting" VALUES('advanced','{"avoid":[],"prefer":[],"most_mb_per_hour":null,"replace_by_itself":false,"sound":""}');
INSERT INTO "setting" VALUES('backups.last','1798795432');
INSERT INTO "setting" VALUES('backups.problem','');
INSERT INTO "setting" VALUES('backups.tried','1798795432');
INSERT INTO "setting" VALUES('known_browsers','ggAJ4rhYp63ZIAfvnrtF16Z1V7R6r7lrcB677iaO0qs');
INSERT INTO "setting" VALUES('languages','["en"]');
INSERT INTO "setting" VALUES('me','e575a1a8d1');
INSERT INTO "setting" VALUES('notices.file','17');
INSERT INTO "setting" VALUES('notices.question','5');
INSERT INTO "setting" VALUES('reads','{"sdh":"either","foreign":false,"only_from":0}');
INSERT INTO "setting" VALUES('recognition.done','1798795434');
INSERT INTO "setting" VALUES('recognition.paused','');
INSERT INTO "setting" VALUES('running','');
INSERT INTO "setting" VALUES('setup','folders');
INSERT INTO "setting" VALUES('site traffic 127.0.0.1','{"calls":[1798795434,1798795434,1798795434,1798795434,1798795435,1798795435,1798795435,1798795435,1798795439,1798795439,1798795439],"limited":0,"strikes":0,"until":0}');
INSERT INTO "setting" VALUES('version','0.1.0');
CREATE TABLE source(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        mark TEXT NOT NULL DEFAULT '',          -- its own bookmark: what came after it is new
        looked INTEGER NOT NULL DEFAULT 0,      -- when it was last asked for what is new
        per_day INTEGER NOT NULL DEFAULT 0,     -- how many questions it allows. 0: it does not say
        used INTEGER NOT NULL DEFAULT 0,
        renews INTEGER NOT NULL DEFAULT 0       -- when its next day begins
    ) STRICT;
INSERT INTO "source" VALUES(3,'1798782420 26589dc12d0bc63c0cae58f3117b6cf9 e848abe4b2c58c960017e3ca395abcb6 cdea1089290d484b8f7845d7cdc14dc8 8153395b7ce1793c18d9630b9d23e2d4 fe381ca80a379beccbed384b24d91ee8',1798795434,0,0,0);
INSERT INTO "source" VALUES(4,'1798782420 a933457247a330c5%20-%20Late.with.Odalys.Finch.2026.12.31.Ulric.Birch.1080p.WEB.H264-KITE fdd6efc3dea94596%20-%20Late.with.Odalys.Finch.2026.12.31.720p.HDTV.x264-CRUMB 96dd16e68f636378%20-%20The.Moth.Department.S02.720p.HDTV.x264-KITE 82662bb1829f5b97%20-%20Late.with.Odalys.Finch.2026.12.30.Silas.Ravn.1080p.WEB.H264-KITE 86d9de4a42780fa9%20-%20Late.with.Odalys.Finch.2026.12.30.720p.HDTV.x264-CRUMB',1798795435,0,0,0);
CREATE TABLE subscription(
        action TEXT NOT NULL,
        connection INTEGER NOT NULL REFERENCES connection(id) ON DELETE CASCADE,
        PRIMARY KEY(action, connection)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE subtitle_answer(
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        language TEXT NOT NULL,
        foreign_only INTEGER NOT NULL,
        what TEXT NOT NULL CHECK (what IN ('search', 'take', 'leave')),
        connection INTEGER NOT NULL DEFAULT 0,
        caption TEXT NOT NULL DEFAULT '',       -- see CaptionDoc
        at INTEGER NOT NULL,
        PRIMARY KEY (file, language, foreign_only)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE subtitle_quota(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        per_day INTEGER NOT NULL,
        remains INTEGER NOT NULL,
        renews INTEGER NOT NULL,
        at INTEGER NOT NULL
    ) STRICT;
INSERT INTO "subtitle_quota" VALUES(7,20,5,0,1798795439);
CREATE TABLE subtitle_search(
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
CREATE TABLE suggestion(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        units TEXT NOT NULL,
        source INTEGER NOT NULL,
        offer TEXT NOT NULL,
        resolution TEXT,
        why TEXT NOT NULL,
        made INTEGER NOT NULL,
        answer INTEGER,                         -- 1: yes, 0: no
        answered INTEGER NOT NULL DEFAULT 0,
        instead TEXT NOT NULL DEFAULT '[]'      -- the files it would take the place of, as they were when it was suggested: see OldDoc
    ) STRICT;
CREATE TABLE tag(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        folded TEXT NOT NULL UNIQUE
    ) STRICT;
CREATE TABLE taken_out(
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        key TEXT NOT NULL,                      -- the number of a catalogue
        value TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (kind, key, value)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE title(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        lead TEXT NOT NULL,                     -- the catalogue whose facts are shown
        added INTEGER NOT NULL,
        home_root TEXT,                         -- the folder its files go in. Chosen once
        home_path TEXT,
        resolution TEXT,                              -- only when the owner chose for this title alone
        size TEXT,
        allowed TEXT NOT NULL DEFAULT '',
        hold TEXT NOT NULL DEFAULT '',
        selection TEXT,
        removed INTEGER,                        -- when the owner took it out. It goes for good once no download of it runs
        changed INTEGER NOT NULL DEFAULT 1,     -- goes up with every change around it, so that what was worked out can be kept until then
        reads TEXT,                             -- the languages for this title alone, as a list. NULL: the usual ones
        -- 1: its videos were put to its episodes since its list changed or the owner said what one of them is. 0: they are looked
        -- at again.
        laid INTEGER NOT NULL DEFAULT 0,
        -- 1: a video was put to it by what is only the likeliest: how many people know a film, or which numbers a show has. What a
        -- media server says about it later is still listened to.
        by_odds INTEGER NOT NULL DEFAULT 0,
        -- The list of episodes that its videos go by, when that is not the one in charge: core.go_by_second. '': it is.
        goes_by TEXT NOT NULL DEFAULT '',
        -- So many of its videos say by their numbers which of the ways it is counted in is meant here.
        telling INTEGER NOT NULL DEFAULT 0,
        profile_rules TEXT                     -- imported quality groups, upgrade cutoff and release exclusion
    ) STRICT;
INSERT INTO "title" VALUES(1,'film','tmdb',1798795434,'films','Copperwing (2025)',NULL,NULL,'','',NULL,NULL,6,NULL,0,0,'',0,NULL);
INSERT INTO "title" VALUES(2,'show','tvmaze',1798795434,'tv','The Glass Parish (2021)',NULL,NULL,'','',NULL,NULL,54,NULL,1,0,'',0,NULL);
INSERT INTO "title" VALUES(3,'show','tvmaze',1798795439,NULL,NULL,NULL,NULL,'','',NULL,NULL,22,NULL,0,0,'',0,NULL);
INSERT INTO "title" VALUES(4,'film','tmdb',1798795439,'films','Grandmother Versus the Moon (2024)',NULL,NULL,'','',NULL,NULL,25,NULL,0,0,'',0,NULL);
CREATE TABLE title_pause(title INTEGER PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE, until INTEGER NOT NULL) STRICT;
CREATE TABLE title_tag(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        tag INTEGER NOT NULL REFERENCES tag(id) ON DELETE CASCADE,
        PRIMARY KEY (title, tag)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE track(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('subtitles', 'sound')),
        language TEXT NOT NULL,
        root TEXT,                              -- NULL: inside the file
        path TEXT,
        for_sdh INTEGER NOT NULL DEFAULT 0,
        foreign_only INTEGER NOT NULL DEFAULT 0,
        pictures INTEGER NOT NULL DEFAULT 0     -- drawn, not written
    ) STRICT;
INSERT INTO "track" VALUES(1,17,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(2,16,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(3,15,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(4,14,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(5,13,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(6,12,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(7,11,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(8,10,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(9,9,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(10,8,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(11,7,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(12,6,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(13,5,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(14,4,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(15,3,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(16,2,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(17,1,'sound','en',NULL,NULL,0,0,0);
INSERT INTO "track" VALUES(18,1,'subtitles','en','films','Copperwing (2025)/Copperwing (2025) 1080p.en.srt',0,0,0);
INSERT INTO "track" VALUES(19,2,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E01 - Pilot.en.srt',0,0,0);
INSERT INTO "track" VALUES(20,3,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E02 - The Ninth Chimney.en.srt',0,0,0);
INSERT INTO "track" VALUES(21,4,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E03 - The Patient Compass.en.srt',0,0,0);
INSERT INTO "track" VALUES(22,5,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E04 - The Salted Orchard.en.srt',0,0,0);
INSERT INTO "track" VALUES(23,6,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E05 - The Reluctant Inheritance.en.srt',0,0,0);
INSERT INTO "track" VALUES(24,7,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E06 - The Quiet Compass.en.srt',0,0,0);
INSERT INTO "track" VALUES(25,8,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E07 - The Second Ferry.en.srt',0,0,0);
INSERT INTO "track" VALUES(26,9,'subtitles','en','tv','The Glass Parish (2021)/Season 01/The Glass Parish - S01E08 - The Counterfeit Harvest.en.srt',0,0,0);
INSERT INTO "track" VALUES(27,10,'subtitles','en','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E01 - The Upside-Down Staircase.en.srt',0,0,0);
INSERT INTO "track" VALUES(28,11,'subtitles','en','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E02 - The Second Anchor.en.srt',0,0,0);
INSERT INTO "track" VALUES(29,12,'subtitles','en','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E03 - The Upside-Down Teaspoon.en.srt',0,0,0);
INSERT INTO "track" VALUES(30,13,'subtitles','en','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E04 - The Reluctant Anchor.en.srt',0,0,0);
INSERT INTO "track" VALUES(31,14,'subtitles','en','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E05 - The Counterfeit Piano.en.srt',0,0,0);
INSERT INTO "track" VALUES(32,15,'subtitles','en','tv','The Glass Parish (2021)/Season 02/The Glass Parish - S02E06 - The Late Harvest.en.srt',0,0,0);
INSERT INTO "track" VALUES(33,18,'sound','en',NULL,NULL,0,0,0);
CREATE TABLE unclear_name(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        said TEXT NOT NULL,                     -- why it is not clear
        units TEXT NOT NULL,                    -- which it could be, the likeliest first
        at INTEGER NOT NULL,
        likely TEXT NOT NULL DEFAULT '[]',      -- what it would be, if one had to say
        UNIQUE (title, name)
    ) STRICT;
CREATE TABLE unit(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        let_go INTEGER,
        -- 1: made for a video that no list had. All that is known of it is what the disk says, and it goes with its video.
        unlisted INTEGER NOT NULL DEFAULT 0,
        -- The number it goes by here, which people see and files are named by: core.numbers_here. NULL for a film.
        season INTEGER,
        episode INTEGER
    ) STRICT;
INSERT INTO "unit" VALUES(1,1,NULL,0,NULL,NULL);
INSERT INTO "unit" VALUES(2,2,NULL,0,1,1);
INSERT INTO "unit" VALUES(3,2,NULL,0,1,2);
INSERT INTO "unit" VALUES(4,2,NULL,0,1,3);
INSERT INTO "unit" VALUES(5,2,NULL,0,1,4);
INSERT INTO "unit" VALUES(6,2,NULL,0,1,5);
INSERT INTO "unit" VALUES(7,2,NULL,0,1,6);
INSERT INTO "unit" VALUES(8,2,NULL,0,1,7);
INSERT INTO "unit" VALUES(9,2,NULL,0,1,8);
INSERT INTO "unit" VALUES(10,2,NULL,0,2,1);
INSERT INTO "unit" VALUES(11,2,NULL,0,2,2);
INSERT INTO "unit" VALUES(12,2,NULL,0,2,3);
INSERT INTO "unit" VALUES(13,2,NULL,0,2,4);
INSERT INTO "unit" VALUES(14,2,NULL,0,2,5);
INSERT INTO "unit" VALUES(15,2,NULL,0,2,6);
INSERT INTO "unit" VALUES(16,2,NULL,0,2,7);
INSERT INTO "unit" VALUES(17,2,NULL,0,2,8);
INSERT INTO "unit" VALUES(18,4,NULL,0,NULL,NULL);
INSERT INTO "unit" VALUES(19,3,NULL,0,1,1);
INSERT INTO "unit" VALUES(20,3,NULL,0,1,2);
INSERT INTO "unit" VALUES(21,3,NULL,0,1,3);
INSERT INTO "unit" VALUES(22,3,NULL,0,1,4);
INSERT INTO "unit" VALUES(23,3,NULL,0,1,5);
INSERT INTO "unit" VALUES(24,3,NULL,0,1,6);
INSERT INTO "unit" VALUES(25,3,NULL,0,1,7);
INSERT INTO "unit" VALUES(26,3,NULL,0,1,8);
INSERT INTO "unit" VALUES(27,3,NULL,0,2,1);
INSERT INTO "unit" VALUES(28,3,NULL,0,2,2);
INSERT INTO "unit" VALUES(29,3,NULL,0,2,3);
INSERT INTO "unit" VALUES(30,3,NULL,0,2,4);
INSERT INTO "unit" VALUES(31,3,NULL,0,2,5);
INSERT INTO "unit" VALUES(32,3,NULL,0,2,6);
INSERT INTO "unit" VALUES(33,3,NULL,0,2,7);
INSERT INTO "unit" VALUES(34,3,NULL,0,2,8);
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
INSERT INTO "unit_facts" VALUES(1,'tmdb','','2025-11-29',118);
INSERT INTO "unit_facts" VALUES(2,'tvmaze','Pilot','2021-03-04T21:00:00-05:00',51);
INSERT INTO "unit_facts" VALUES(3,'tvmaze','The Ninth Chimney','2021-03-11T21:00:00-05:00',51);
INSERT INTO "unit_facts" VALUES(4,'tvmaze','The Patient Compass','2021-03-18T21:00:00-04:00',51);
INSERT INTO "unit_facts" VALUES(5,'tvmaze','The Salted Orchard','2021-03-25T21:00:00-04:00',51);
INSERT INTO "unit_facts" VALUES(6,'tvmaze','The Reluctant Inheritance','2021-04-01T21:00:00-04:00',51);
INSERT INTO "unit_facts" VALUES(7,'tvmaze','The Quiet Compass','2021-04-08T21:00:00-04:00',51);
INSERT INTO "unit_facts" VALUES(8,'tvmaze','The Second Ferry','2021-04-15T21:00:00-04:00',51);
INSERT INTO "unit_facts" VALUES(9,'tvmaze','The Counterfeit Harvest','2021-04-22T21:00:00-04:00',51);
INSERT INTO "unit_facts" VALUES(10,'tvmaze','The Upside-Down Staircase','2026-06-03T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(11,'tvmaze','The Second Anchor','2026-06-10T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(12,'tvmaze','The Upside-Down Teaspoon','2026-06-17T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(13,'tvmaze','The Reluctant Anchor','2026-06-24T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(14,'tvmaze','The Counterfeit Piano','2026-07-01T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(15,'tvmaze','The Late Harvest','2026-07-08T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(16,'tvmaze','The Crooked Inheritance','2026-07-15T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(17,'tvmaze','The Crooked Harvest','2026-07-22T05:38:00-04:00',51);
INSERT INTO "unit_facts" VALUES(18,'tmdb','','2024-10-13',92);
INSERT INTO "unit_facts" VALUES(19,'tvmaze','Pilot','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(20,'tvmaze','The Unposted Signal','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(21,'tvmaze','The Missing Ladder','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(22,'tvmaze','The Crooked Chimney','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(23,'tvmaze','The Folded Orchard','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(24,'tvmaze','The Distant Teaspoon','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(25,'tvmaze','The Crooked Kettle','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(26,'tvmaze','The Unposted Alibi','2025-12-29',49);
INSERT INTO "unit_facts" VALUES(27,'tvmaze','The Crooked Ladder','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(28,'tvmaze','The Upside-Down Chimney','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(29,'tvmaze','The Copper Postcard','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(30,'tvmaze','The Second Postcard','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(31,'tvmaze','The Upside-Down Orchard','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(32,'tvmaze','The Late Staircase','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(33,'tvmaze','The Copper Inheritance','2026-12-29',49);
INSERT INTO "unit_facts" VALUES(34,'tvmaze','The Paper Lantern','2026-12-29',49);
CREATE TABLE unit_ident(
        title INTEGER NOT NULL REFERENCES title(id) ON DELETE CASCADE,
        catalogue TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        unit INTEGER NOT NULL REFERENCES unit(id) ON DELETE CASCADE,
        PRIMARY KEY (title, catalogue, key, value)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006000',2);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006001',3);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006002',4);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006003',5);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006004',6);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006005',7);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006006',8);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006007',9);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006008',10);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006009',11);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006010',12);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006011',13);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006012',14);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006013',15);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006014',16);
INSERT INTO "unit_ident" VALUES(2,'tvmaze','tvmaze','9006015',17);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010000',19);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010001',20);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010002',21);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010003',22);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010004',23);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010005',24);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010006',25);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010007',26);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010008',27);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010009',28);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010010',29);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010011',30);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010012',31);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010013',32);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010014',33);
INSERT INTO "unit_ident" VALUES(3,'tvmaze','tvmaze','9010015',34);
CREATE TABLE unmatched_folder(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        root TEXT NOT NULL,
        folder TEXT NOT NULL,                   -- below the root. '': they lie at its top
        name TEXT NOT NULL,                     -- the title they seem to be, when a folder holds several
        found INTEGER NOT NULL,
        next INTEGER NOT NULL DEFAULT 0,        -- when to resolution it up. Later than now after a catalogue did not answer
        tries INTEGER NOT NULL DEFAULT 0,
        title INTEGER REFERENCES title(id) ON DELETE SET NULL,  -- known, and it is about the episodes
        asked INTEGER,                          -- since when only the owner can say what it is
        said TEXT NOT NULL DEFAULT '',          -- why
        guesses TEXT NOT NULL DEFAULT '[]',     -- what it could be, the likeliest first: see GuessDoc
        told TEXT NOT NULL DEFAULT '',          -- what the owner said it is: see GuessDoc
        left INTEGER,                           -- when the owner said to leave it alone
        -- What the owner said that it is not: see PairDoc. Then nobody but them says what it is.
        isnt TEXT NOT NULL DEFAULT '[]',
        UNIQUE (root, folder, name)
    ) STRICT;
INSERT INTO "unmatched_folder" VALUES(18,'films','holiday','',1798795507,0,0,NULL,1798795507,'No film “holiday” found','[]','',NULL,'[]');
CREATE TABLE unmatched_folder_file(
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        stamp TEXT NOT NULL DEFAULT '',
        unmatched_folder INTEGER NOT NULL REFERENCES unmatched_folder(id) ON DELETE CASCADE,
        found INTEGER NOT NULL DEFAULT 0,       -- first seen on this path, independently of its siblings
        PRIMARY KEY (root, path)
    ) STRICT, WITHOUT ROWID;
INSERT INTO "unmatched_folder_file" VALUES('films','holiday/beach.avi',100000,'16777233/131361145/100000/1798795447053358942/1798795447055074906',18,1798795507);
CREATE TABLE unmatched_folder_gone(
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        unmatched_folder INTEGER NOT NULL REFERENCES unmatched_folder(id) ON DELETE CASCADE,
        since INTEGER NOT NULL,
        looks INTEGER NOT NULL,
        found INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (root, path)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE unreadable_folder(
        root TEXT NOT NULL,
        path TEXT NOT NULL,
        since INTEGER NOT NULL,
        asked INTEGER,
        answer INTEGER,                         -- 1: go on as if it was not there. 0: wait until it can be read
        PRIMARY KEY (root, path)
    ) STRICT, WITHOUT ROWID;
CREATE TABLE untracked_download(downloader INTEGER NOT NULL, job TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (downloader, job)) STRICT, WITHOUT ROWID;
CREATE TABLE video_details(
        file INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE CASCADE,
        bytes INTEGER NOT NULL,                 -- how large it was. Of another size it is another file
        tries INTEGER NOT NULL,                 -- how often somebody began to open it
        at INTEGER NOT NULL DEFAULT 0,          -- when that was done. 0: it never was
        trouble TEXT NOT NULL DEFAULT '',       -- why it does not open
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        codec TEXT NOT NULL DEFAULT '',
        light TEXT NOT NULL DEFAULT '',
        rate INTEGER NOT NULL DEFAULT 0         -- pictures in a thousand seconds. 0: it does not say
    ) STRICT;
INSERT INTO "video_details" VALUES(1,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(2,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(3,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(4,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(5,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(6,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(7,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(8,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(9,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(10,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(11,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(12,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(13,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(14,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(15,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(16,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(17,200000,1,1798795434,'',1920,1080,'h264','',24000);
INSERT INTO "video_details" VALUES(18,4938954407,1,1798795446,'',1920,1080,'h264','',24000);
CREATE TABLE watchlist_item(
        key TEXT PRIMARY KEY,                   -- the part it came through, and what that calls it
        connection INTEGER NOT NULL,
        who INTEGER NOT NULL REFERENCES requester(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('film', 'show')),
        name TEXT NOT NULL,
        year INTEGER,
        ids TEXT NOT NULL,
        fleeting INTEGER NOT NULL,
        standing TEXT NOT NULL CHECK (standing IN ('nameless', 'taken', 'at_hand', 'removed', 'gone')),
        request INTEGER,                           -- the Request it became
        made INTEGER NOT NULL DEFAULT 0,        -- 1: its title is here only because of it
        verdict TEXT NOT NULL DEFAULT '' CHECK (verdict IN ('', 'declined', 'removed')),    -- what the owner did about it, for should it come back
        said INTEGER NOT NULL DEFAULT 0,        -- 1: the owner was told that a title they took out is still on this list
        heard INTEGER NOT NULL,
        missed INTEGER NOT NULL DEFAULT 0,
        since INTEGER NOT NULL DEFAULT 0,
        tries INTEGER NOT NULL DEFAULT 0,       -- how often its name was looked up
        next INTEGER NOT NULL DEFAULT 0,
        -- When it was taken off its list, and the Request that stayed: lists have slips, and it may be there again tomorrow.
        off INTEGER NOT NULL DEFAULT 0,
        was INTEGER,
        passed INTEGER NOT NULL DEFAULT 0       -- 1: it was on the list already when that was looked at first, and is left alone
    ) STRICT, WITHOUT ROWID;
INSERT INTO "watchlist_item" VALUES('plex.watchlist 184643b7ba395c3e ee1521bb0a23263b68d5b132',10,2,'show','The Moth Department',2025,'[{"key":"imdb","value":"tt99500010"},{"key":"tmdb","value":"9500010"},{"key":"tvdb","value":"8900010"}]',0,'taken',1,1,'',0,1798795439,0,0,0,1798796039,0,NULL,0);
INSERT INTO "watchlist_item" VALUES('plex.watchlist dd060c10750cdea8 a303f2b42ba9e8826694e847',10,3,'film','Grandmother Versus the Moon',2024,'[{"key":"imdb","value":"tt99000013"},{"key":"tmdb","value":"9000013"},{"key":"tvdb","value":"8900013"}]',0,'taken',2,1,'',0,1798795439,0,0,0,1798796039,0,NULL,0);
CREATE TABLE watchlist_state(
        connection INTEGER PRIMARY KEY REFERENCES connection(id) ON DELETE CASCADE,
        how TEXT NOT NULL DEFAULT '',
        began INTEGER NOT NULL DEFAULT 0
    ) STRICT;
INSERT INTO "watchlist_state" VALUES(10,'careful',1798795439);
CREATE INDEX tagged_titles ON title_tag(tag);
CREATE INDEX facts_due ON facts(due) WHERE catalogue <> '';
CREATE INDEX ident_value ON ident(key, value);
CREATE INDEX alias_title ON alias(title);
CREATE INDEX unit_title ON unit(title);
CREATE INDEX unit_airs ON unit_facts(airs) WHERE airs <> '';
CREATE INDEX unit_ident_unit ON unit_ident(unit);
CREATE INDEX number_unit ON number(unit);
CREATE INDEX second_number_unit ON second_number(unit) WHERE unit IS NOT NULL;
CREATE INDEX file_title ON file(title);
CREATE INDEX file_added ON file(added);
CREATE INDEX removed_due ON removed_video(due, retry) WHERE due > 0;
CREATE INDEX removed_waiting ON removed_video(retry) WHERE moved = 0 AND replacement > 0;
CREATE INDEX removed_root ON removed_video(root, moved);
CREATE INDEX file_unit_unit ON file_unit(unit);
CREATE INDEX track_file ON track(file);
CREATE INDEX track_beside ON track(root) WHERE root IS NOT NULL;
CREATE INDEX server_notice_place ON server_notice(place);
CREATE INDEX requester_key_requester ON requester_key(requester);
CREATE INDEX monitor_title ON request(title);
CREATE INDEX request_asked ON request(at) WHERE answer = 'asked';
CREATE UNIQUE INDEX request_key ON request(key) WHERE key <> '';
CREATE INDEX watchlist_item_connection ON watchlist_item(connection);
CREATE INDEX watchlist_item_who ON watchlist_item(who);
CREATE INDEX watchlist_item_request ON watchlist_item(request) WHERE request IS NOT NULL;
CREATE INDEX play_unit ON play(unit);
CREATE INDEX play_began ON play(began);
CREATE INDEX play_seen ON play(server, seen);
CREATE INDEX play_person ON play(server, person, began);
CREATE INDEX play_loose ON play(id) WHERE unit IS NULL;
CREATE INDEX suggestion_title ON suggestion(title);
CREATE INDEX release_block_title ON release_block(title);
CREATE INDEX release_mark_block ON release_mark(block);
CREATE INDEX music_artist_words ON music_artist(words);
CREATE INDEX music_album_words ON music_album(artist, words);
CREATE INDEX music_song_artist ON music_song(artist, version);
CREATE INDEX music_song_album ON music_song(album);
CREATE INDEX music_file_album ON music_file(album);
CREATE INDEX music_file_song ON music_file(song);
CREATE INDEX music_file_recording ON music_file(recording) WHERE recording <> '';
CREATE INDEX music_file_words ON music_file(words, album) WHERE recording = '';
CREATE INDEX music_rejection_album ON music_rejection(album) WHERE album IS NOT NULL;
CREATE INDEX music_rejection_song ON music_rejection(song) WHERE song IS NOT NULL;
CREATE INDEX download_album ON download(album) WHERE album IS NOT NULL;
CREATE UNIQUE INDEX music_active_album ON download(album) WHERE album IS NOT NULL AND stage <> 'closed';
CREATE INDEX download_song ON download(song) WHERE song IS NOT NULL;
CREATE UNIQUE INDEX music_active_song ON download(song) WHERE song IS NOT NULL AND stage <> 'closed';
CREATE INDEX download_block ON download(blocked_by) WHERE blocked_by IS NOT NULL;
CREATE INDEX download_running ON download(id) WHERE stage <> 'closed';
CREATE INDEX download_title ON download(title);
CREATE INDEX download_ended ON download(downloader, ended) WHERE stage IN ('leaving', 'closed');
CREATE INDEX download_wasted ON download(ended) WHERE how IN ('bad damaged', 'bad unfit');
CREATE INDEX rejected_post_block ON rejected_post(blocked_by) WHERE blocked_by IS NOT NULL;
CREATE INDEX rejected_post_title ON rejected_post(title);
CREATE INDEX filing_downloads ON filing(download);
CREATE INDEX filing_open ON filing(to_root, to_path) WHERE done = 0;
CREATE INDEX unmatched_folder_open ON unmatched_folder(next) WHERE asked IS NULL AND left IS NULL;
CREATE INDEX unmatched_folder_file_unmatched_folder ON unmatched_folder_file(unmatched_folder);
CREATE INDEX unmatched_folder_gone_unmatched_folder ON unmatched_folder_gone(unmatched_folder);
CREATE INDEX server_item_path ON server_item(root, path);
CREATE INDEX server_item_of_title ON server_item(title);
CREATE UNIQUE INDEX event_import ON event(source, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX event_time ON event(at, id);
CREATE INDEX event_action ON event(action, at, id);
CREATE INDEX event_title ON event(title, at, id) WHERE title IS NOT NULL;
CREATE INDEX event_job ON event(job, at, id) WHERE job <> '';
CREATE INDEX event_trace ON event(trace, at, id) WHERE trace <> '';
CREATE INDEX event_source ON event(source, at, id);
CREATE INDEX event_outcome ON event(outcome, at, id);
CREATE INDEX event_live ON event(id) WHERE external_id IS NULL;
CREATE INDEX event_past ON event(at, id) WHERE external_id IS NOT NULL;
CREATE INDEX delivery_event ON delivery(event);
CREATE TRIGGER queue_event AFTER INSERT ON event WHEN NEW.external_id IS NULL BEGIN
        INSERT INTO delivery(connection, event)
        SELECT DISTINCT connection, NEW.id FROM subscription WHERE action = NEW.action
            OR (NEW.action = 'request.created' AND NEW.outcome = 'pending' AND action = 'request.pending');
    END;
CREATE TRIGGER facts_in AFTER INSERT ON facts BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER facts_new AFTER UPDATE ON facts BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER facts_out AFTER DELETE ON facts BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER unit_new AFTER UPDATE ON unit BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER file_in AFTER INSERT ON file BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER file_new AFTER UPDATE ON file BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER file_out AFTER DELETE ON file BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER request_in AFTER INSERT ON request BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER request_new AFTER UPDATE ON request BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER request_out AFTER DELETE ON request BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER download_in AFTER INSERT ON download BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER download_new AFTER UPDATE ON download BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER block_in AFTER INSERT ON release_block BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER block_out AFTER DELETE ON release_block BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER noted_in AFTER INSERT ON rejected_post BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER filing_in AFTER INSERT ON filing BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM download WHERE id = NEW.download); END;
CREATE TRIGGER filing_new AFTER UPDATE ON filing BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM download WHERE id = NEW.download); END;
CREATE TRIGGER filing_out AFTER DELETE ON filing BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM download WHERE id = OLD.download); END;
CREATE TRIGGER search_record_in AFTER INSERT ON search_record BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER search_record_new AFTER UPDATE ON search_record BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER search_record_out AFTER DELETE ON search_record BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = OLD.unit); END;
CREATE TRIGGER again_in AFTER INSERT ON replace_request BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER again_out AFTER DELETE ON replace_request BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = OLD.unit); END;
CREATE TRIGGER pick_in AFTER INSERT ON pick BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER pick_new AFTER UPDATE ON pick BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER pick_out AFTER DELETE ON pick BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER retry_override_in AFTER INSERT ON retry_override BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER retry_override_new AFTER UPDATE ON retry_override BEGIN UPDATE title SET changed = changed + 1 WHERE id = (SELECT title FROM unit WHERE id = NEW.unit); END;
CREATE TRIGGER second_in AFTER INSERT ON second_listing BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER second_new AFTER UPDATE ON second_listing BEGIN UPDATE title SET changed = changed + 1 WHERE id = NEW.title; END;
CREATE TRIGGER second_out AFTER DELETE ON second_listing BEGIN UPDATE title SET changed = changed + 1 WHERE id = OLD.title; END;
CREATE TRIGGER again_over AFTER INSERT ON file_unit BEGIN DELETE FROM replace_request WHERE unit = NEW.unit; END;
CREATE TRIGGER request_ended AFTER DELETE ON request BEGIN UPDATE watchlist_item SET standing = 'removed', request = NULL, verdict = 'removed', said = 0 WHERE request = OLD.id; END;
