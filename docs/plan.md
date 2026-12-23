# Plan and progress

Each milestone is done when its checks pass in CI on Linux and macOS. The checks are the definition; the prose is a summary.

## 0. Foundation
- [x] `./dev setup`, `check`, `test`, `e2e`, `ui`, `run` and `verify` work from a clean clone on both systems
- [x] SQLite and libcurl services with tests, including kill -9 while writing
- [x] The pretend world, with a control API
- [x] CI green on macOS arm64, Linux x86-64 and Linux arm64

## 1. Core, sign-in, onboarding
- [ ] The tests of `Owner` in `tests/e2e/test_starting.py`, skipped until now, pass
- [ ] First run in a browser: sign-in, folders, media server, source, grabber, quality, subtitles
- [ ] Every connection can be tested before it is saved, and says what is wrong in plain words
- [ ] Films and shows already in the folders are recognised
- [ ] Restarting halfway through setup carries on where it was

## 2. Ask, download, file
- [ ] Ask for a film: it is found, ordered, fetched, checked, filed, and shows as ready
- [ ] The same for a show, a season pack and a new episode on the day it airs
- [ ] A dead post is set aside and the next one is tried
- [ ] Killing arrtery at any point loses nothing and downloads nothing twice
- [ ] A root that goes away stops work on that root only, and comes back by itself
- [ ] An unsure match asks the owner once

## 3. Media servers, requests, overview
- [ ] Who is watching what, live, from Plex and Jellyfin
- [ ] A new file is visible in the media server within a minute
- [ ] Plex watchlists become wants; the owner approves from a phone
- [ ] Plays are recorded once per sitting, with history that survives the media server renumbering things

## 4. Subtitles
- [ ] Wanted languages are found, checked against the file and placed beside it
- [ ] Languages already inside the file are left alone

## 5. Our own grabbers
- [ ] A Usenet engine passes the grabber laws and replaces SABnzbd without a change to `core`
- [ ] A torrent extension does the same

## Later
Importing an existing Sonarr and Radarr setup; a Mac app; long-running anime with split seasons; music.
