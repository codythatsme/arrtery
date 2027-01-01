# Arrtery interface comparisons

128 screens and interaction states, 570 before-and-after pairs. Choose a number to open that set. Select an image for the original PNG.

[Watch the walkthrough](walkthrough.mp4?raw=true) · [Download all comparisons](https://github.com/codythatsme/arrtery/archive/refs/heads/pr-images/simplify-dense-ui-screens.zip) and open [index.html](index.html) for an offline gallery.

| Area | Phone | Phone · dark | Desktop | Desktop · dark | Narrow phone | Phone · 200% text | Desktop · 200% text |
| --- | --: | --: | --: | --: | --: | --: | --: |
| Untracked downloads | [10](compare/phone-light/untracked.md) | [10](compare/phone-dark/untracked.md) | [10](compare/desktop-light/untracked.md) | [10](compare/desktop-dark/untracked.md) | [4](compare/320-light/untracked.md) | [2](compare/390-light/untracked.md) | [2](compare/1200-light/untracked.md) |
| Downloads and activity | [10](compare/phone-light/activity.md) | [10](compare/phone-dark/activity.md) | [10](compare/desktop-light/activity.md) | [10](compare/desktop-dark/activity.md) | [3](compare/320-light/activity.md) | [2](compare/390-light/activity.md) | [2](compare/1200-light/activity.md) |
| TV shows and films | [13](compare/phone-light/titles.md) | [13](compare/phone-dark/titles.md) | [13](compare/desktop-light/titles.md) | [13](compare/desktop-dark/titles.md) | [3](compare/320-light/titles.md) | [2](compare/390-light/titles.md) | [2](compare/1200-light/titles.md) |
| Episode matching | [5](compare/phone-light/episodes.md) | [5](compare/phone-dark/episodes.md) | [5](compare/desktop-light/episodes.md) | [5](compare/desktop-dark/episodes.md) | [2](compare/320-light/episodes.md) | — | — |
| Releases and subtitles | [12](compare/phone-light/releases.md) | [12](compare/phone-dark/releases.md) | [12](compare/desktop-light/releases.md) | [12](compare/desktop-dark/releases.md) | [1](compare/320-light/releases.md) | — | — |
| Questions and recognition | [12](compare/phone-light/questions.md) | [12](compare/phone-dark/questions.md) | [12](compare/desktop-light/questions.md) | [12](compare/desktop-dark/questions.md) | [3](compare/320-light/questions.md) | [2](compare/390-light/questions.md) | [2](compare/1200-light/questions.md) |
| Requests and playback | [8](compare/phone-light/requests.md) | [8](compare/phone-dark/requests.md) | [8](compare/desktop-light/requests.md) | [8](compare/desktop-dark/requests.md) | [2](compare/320-light/requests.md) | [3](compare/390-light/requests.md) | [3](compare/1200-light/requests.md) |
| Music | [17](compare/phone-light/music.md) | [17](compare/phone-dark/music.md) | [17](compare/desktop-light/music.md) | [17](compare/desktop-dark/music.md) | [3](compare/320-light/music.md) | [2](compare/390-light/music.md) | [3](compare/1200-light/music.md) |
| Connections and notifications | [7](compare/phone-light/connections.md) | [7](compare/phone-dark/connections.md) | [7](compare/desktop-light/connections.md) | [7](compare/desktop-dark/connections.md) | [2](compare/320-light/connections.md) | — | — |
| People, API keys and tags | [8](compare/phone-light/people.md) | [8](compare/phone-dark/people.md) | [8](compare/desktop-light/people.md) | [8](compare/desktop-dark/people.md) | [2](compare/320-light/people.md) | — | — |
| Folders, quality and cleanup | [12](compare/phone-light/folders.md) | [12](compare/phone-dark/folders.md) | [12](compare/desktop-light/folders.md) | [12](compare/desktop-dark/folders.md) | [2](compare/320-light/folders.md) | — | — |
| Setup and imports | [11](compare/phone-light/setup.md) | [11](compare/phone-dark/setup.md) | [13](compare/desktop-light/setup.md) | [13](compare/desktop-dark/setup.md) | [4](compare/320-light/setup.md) | [4](compare/390-light/setup.md) | [4](compare/1200-light/setup.md) |
| Total | 125 | 125 | 127 | 127 | 31 | 17 | 18 |

The regular captures use a 390 × 844 phone and a 1440 × 990 desktop in light and dark mode. The extra layouts cover a 320-pixel phone and selected screens at twice the normal text size on 390- and 1200-pixel viewports.

Both sides use the same sample library and the same viewport. A few cases use controlled sample responses for duplicate releases, long plots, stopped downloads, music results and confirmations. Each pair shows the same task, including the closest available step when an action moved. Some longer pages are captured in full.

The baseline is [main at 7fa614d1](https://github.com/codythatsme/arrtery/commit/7fa614d111a3ff19bf1b53f5f56e16b04e032a51). The updated app is [the change at 981a3ddb](https://github.com/codythatsme/arrtery/commit/981a3ddb1e1f26f9967e01ee32524738a55c2178).

## Audit coverage

The comparisons follow the app from the first import through everyday use. The review also covered sign-in, navigation, the library, search, empty results, health, the settings index, languages, dry run, address, password, advanced settings and About. These views already had a clear primary task or used a component covered in another comparison.

### Untracked downloads

Recognized releases lead with title, episode or year, and library status. Open one row to inspect the source or act on the file.

### Downloads and activity

Progress, problems and retry times stay visible. Open an item for controls, release names or diagnostic details.

### TV shows and films

The overview shows status and current choices above the seasons or film. Settings, full plots and removal decisions are available on demand.

### Episode matching

Start with a season, inspect a file and choose its episodes. Selected counts stay with each season and the submit button stays in reach.

### Releases and subtitles

Quality, size, compatibility and warnings help distinguish results. Opening a result reveals its full name and actions. A filename search keeps the matching names visible.

### Questions and recognition

Scan the queue by title and problem. Open a question for the relevant instructions, affected files and choices. Recognition separates possible matches from file management.

### Requests and playback

The queue shows who requested each title and its state. Request options and playback diagnostics stay with the selected item.

### Music

Albums and songs show version, availability and progress. Open one item for tracking, retry or download actions. Artist preferences sit together.

### Connections and notifications

Current connections take priority. Providers, limits and event groups expand as needed. Testing and saving share one next step.

### People, API keys and tags

Permission and usage summaries stay visible. Editing, merging, revoking and deleting are scoped to the item you choose.

### Folders, quality and cleanup

Related inputs share a row where space permits. Folder creation, special naming cases and retention settings expand when needed.

### Setup and imports

Review the planned import in labeled groups. Open a title, season list, downloader or notification to see its details before applying.

