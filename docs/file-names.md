# File names

Open **Settings → File names** and choose **Films** or **TV shows**. The examples change as you edit. **Reset film names** and **Reset TV names** restore the defaults for that tab. **Save file names** saves both tabs.

Arrtery uses these paths by default, relative to your library folders.

```text
Paper Lanterns (2024)/Paper Lanterns (2024) - 1080p.mkv
Harbour Lights (2021)/Season 01/Harbour Lights (2021) - S01E02 - Low Water.mkv
Harbour Lights (2021)/Season 00/Harbour Lights (2021) - S00E01 - First Light.mkv
```

Saving leaves existing files and folders alone. A title keeps its assigned folder, and new episodes go beside others from the same season when arrtery can identify that folder. A new season uses your current choice. Replacement downloads get new names when filed. A file already on its way to a recorded destination can finish there.

- **Title folders** can include the year and a catalogue ID. For films, choose TMDB or IMDb. For TV shows, choose TVDB or IMDb. Missing years and IDs are left out. The year helps distinguish titles with the same name.
- **Film files** always include the film title. The year and measured resolution are optional.
- **Season folders** can use `Season 01`, `Season 1`, `S01` or `01`. Turn them off to put episodes directly in the series folder. With folders enabled, season zero can use `Specials`.
- **Episode files** keep their episode numbers. Choose a series title with or without the year, or start with the number. Episode titles and measured resolution are optional. Consecutive episodes can use `S01E02-E03` or `S01E02E03`. Gaps and different seasons keep separate labels. Very long runs use a range, and long lists of separate numbers use the first number and a count. Arrtery keeps the complete episode assignments.
- **Separators** apply to file names. Dots also replace spaces within the title. The actual video supplies the extension.

Arrtery removes hidden characters, handles reserved names and punctuation, and shortens long names on text boundaries. It budgets 200 bytes for the video name before its extension, leaving room for subtitle languages and flags. If a name is taken, the next copy gets a number such as ` (2)`. An approved replacement can take the place of the copy it replaces.

Subtitles use the final video name, including any copy number, with endings such as `.en.forced.sdh.srt`. In a download folder, a matching `.nfo` or JPG, JPEG, PNG or WebP image up to 16 MiB can follow its video. These must share the same folder and base name. Images can also end in `-poster`, `-thumb` or `-fanart`. Existing artwork and notes take priority. Other documents, unrelated images and programs are skipped. Arrtery does not reorganize your existing sidecars.

During setup you can [preview naming settings from Sonarr and Radarr](import.md#file-names).
