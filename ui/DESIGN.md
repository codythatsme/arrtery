# How arrtery looks and speaks

For a household, not for a server room. Somebody opens it on a sofa to see whether tonight's film is there. So:

1. **It speaks in sentences.** Every screen opens with one: *Salt and Satellites is ready to watch.* *Sam and Noor asked for something.* *Everything works.* Not a title, not a row of numbers. If a screen has nothing to say, that is what it says. The library counts itself: *318 titles are in your library.*
2. **Posters are the decoration.** They bring the colour; everything else keeps out of their way. The page takes its light from the poster it is about. No cards, no panels, no grey boxes: space and a hairline are enough.
3. **Red means it is moving.** The accent is for what is alive right now: a download, somebody watching, the step you are on. Never a button, never an error. When nothing moves, nothing is red.
4. **Trouble is amber and has words.** What went wrong, that nothing is lost, and what to do. Never a code, never colour alone. It comes before how long something takes. Pressing it leads to where it can be mended, and what it is about is open there, never folded away. Trouble that mends itself is no trouble: it has a clock and says when it goes on, in Settings only.
5. **Ready goes without saying.** A library is a place where things are ready. Only the rest is labelled.

The code is `app/src/look/`. Change it and this page together.

## Colour

Two rooms: the foyer by day, the dark of the hall by night. Both are tinted towards plum (hue 345), so posters sit in something warmer than grey. Each is chosen, not one turned inside out.

| Token | For | Light | Dark |
|---|---|---|---|
| `bg` | the page | `#f9f4f7` | `#140b10` |
| `raised` | fields, the picture beside setup | `#fffdfe` | `#21151c` |
| `line` | hairlines, empty tracks. Decoration only | `#dfd6db` | `#362930` |
| `edge` | the edge of a field, chip or quiet button | `#8a7b83` | `#796a72` |
| `ink` | words, the main button | `#27151f` | `#f5eef2` |
| `soft` | quieter words | `#695660` | `#b9abb2` |
| `pulse` | the accent: moving right now | `#d31340` | `#fc4760` |
| `amber` | needs you | `#8a560c` | `#f2be62` |
| `wash` | what amber's words lie on | `#f8ebd7` | `#2a1e0c` |

Contrast (WCAG), light · dark, held by `look::tests::every_pair_we_use_can_be_read`:

| | on `bg` | on `raised` | on `wash` | needs |
|---|---|---|---|---|
| `ink` | 15.9 · 16.9 | 17.0 · 15.4 | 14.7 · 14.2 | 7 |
| `soft` | 6.2 · 8.8 | 6.7 · 8.0 | 5.8 · 7.4 | 4.5 |
| `amber` | 5.7 · 11.3 | 6.1 · 10.3 | 5.2 · 9.5 | 4.5 |
| `pulse` | 4.9 · 5.7 | 5.2 · 5.2 | never | 4.5 |
| `edge` | 3.7 · 3.8 | 3.9 · 3.4 | never | 3 |
| the page's colour on the main button | 15.9 · 16.9 | | | 7 |

**Light from a poster.** `posters::light` keeps only the hues of the poster, sets how light they are itself (0.885 by day, 0.315 by night, in OKLab) and fades them into the page. So `soft` keeps 4.5 to 1 on any poster's light, black or white; a test goes through the extremes. It is a 32 by 48 picture stretched over the page, not a blur, so it costs nothing on a phone without a GPU.

## Type

One family, [Bricolage Grotesque](https://github.com/ateliertriay/bricolage): warm, a little odd, good at being large. It is variable, so the large sizes use its display drawing and the small ones its text drawing. Four sizes and no more:

| | Size / line | Weight | For |
|---|---|---|---|
| `VOICE` | 30/34, on a desk 44/48 | 640 | the one sentence |
| `HEADING` | 20/26 | 620 | a part of the page |
| `BODY`, `STRONG` | 16/24 | 400, 600 | everything you read or press |
| `SMALL`, `SMALL_STRONG` | 13.5/19 | 430, 600 | what stands beside it |

The names under the navigation on a phone and the count beside Requests are the two exceptions, at 11.5. Headings wrap; they are never cut. A title under a poster may take two lines and is then cut, because the poster and the screen reader both have it whole.

## Space and shape

- Steps of 4: 4 8 12 16 20 28 44 64. Generous between parts (44 on a phone, 52 to 64 on a desk), tight inside one.
- Margins: 20 on a phone; 40 on a desk, and never wider than 1200 inside. From 860 points wide the navigation moves from the bottom to the top. There it is clear while the page is at its very beginning, so a poster's light reaches the edge, and has the page's own colour as soon as anything is under it.
- On a phone the poster on Home takes a third of the window at most, and what waits for an answer comes right after the sentence. Held sideways, the poster stands beside the words.
- Text, questions and lists on one page end at the same line, 720 wide at most.
- Posters are 2:3 with corners of 8 (small), 10 (grid) and 14 (the one the page is about), with a hairline of light so a dark one does not melt into the dark.
- Buttons are pills: 52 tall, or 40 beside something. Fields are 52 tall with corners of 14. Nothing to press is smaller than 36.
- One main button on a screen, in ink. The rest are outlined or plain. A list of things to answer is the exception: each has its own *Yes*.
- On a phone what you press most is at the bottom, where a thumb is.

## Motion

Springs, from `look::motion`, and each explains something:

| | | |
|---|---|---|
| `TOUCH` | 0.22 s | the thing under your finger gives a little |
| `MOVE` | 0.38 s | the mark in the navigation slides to where you went; a step of setup comes from the side you are heading to |
| `FLOW` | 0.9 s | progress. Slow, so a jump in the numbers still reads as one thing flowing |

A beating dot means something is alive; three dots, in a button or where a list will be, mean it is being worked on. Nothing moves on its own to look busy, and nothing moves on the first frame. Reduce Motion is Rune's to honour, and it does.

## Without a mouse, without a server

The navigation comes first for the keyboard and the screen reader. A new screen, and every question of setup, begins with its first words: they get the focus, and the browser's tab gets its name. Going back to the library leads to the card you came from. All of it is in `Model::settle_in`, in one place, so that no way of getting somewhere can forget it.

What is on screen stays when the server does not answer, with one line above it: *arrtery is not answering. This is from 23:40. Trying again.* Only a search never shows what was found for other words.

A slow start shows how far it is, says after five seconds what it is doing, and begins again when the line breaks in the middle.

## Setup

One decision to a screen: the question, why it matters in a sentence, the answer, and one way on. What a connection needs is drawn from the part's own settings. Only what is needed shows; the rest is behind *More choices*. Everything is tried before it is kept, and what is wrong is said under the field it is about, which comes into the middle of the window for that: on a phone the button that was pressed may be three screens away. What is wrong and belongs to no field is said right above the button that was pressed, never at the end of the form. Where skipping is allowed the button says what you are choosing (*I don't have one yet*), not *Skip*. The browser's Back goes back one question, as the arrow does: every question somebody goes on to is an entry in its history. A list of wishes with more than ten titles of the owner's on it asks one thing more, in the same form: how many there are, and whether to begin with *Only what is added from now on*, which is chosen already, with all of them or with none. As long as arrtery brings no key for TMDB, films get a question of their own (*What are your films called?*), and what was left out is said on the last page. Look and Size are shown as what they cost: gigabytes an hour, and how many hours fit on the disk.

Every question begins at its top, however far down the one before it was scrolled: each has a scroller of its own.

Whoever has no folders yet is not sent to a terminal. In a place without any, one press makes *films* and *tv* there; elsewhere *Make a folder here* asks for its name (`choices.rs`). What cannot be made says why, under the field.

Once a site or program is connected there are two ways on: *Continue*, and quietly *Add another site* or *Add another program*. Whoever goes there and wants none after all presses *That is all of them*. What there may be several of can be given a name, *What to call it here*, behind *More choices*; left empty, a site has the name that it gives itself. arrtery's own way to Usenet stands first among the downloaders, as *arrtery, from Usenet*, because whoever has nothing yet needs nothing else for it. It is called that wherever it stands beside others (`connecting::called`), unless somebody gave it a name. Its form asks for three things, and says above them what a news server is and that it is not the site one searches. Once it works, a third way on is *Add another news server*. The last page names everything that was connected, says where subtitles come from, and that Settings has a place for more.

On a desk the other half of the window shows how the pieces fit together, from finding to watching, with the one we are talking about lit and the finished ones filled in. It is the whole idea of arrtery on one line.

## Settings

The picture beside setup, grown up: the way from finding to watching, with who does what at each step. Six steps across a desk, down a phone. A step in ink works; one that waits for you is amber; one that is empty is an outline, says what is not possible without it, and has a way to add it. So whatever setup let people do later has its place here. What is not on that way (people, names, the owner) stands below it.

Every line leads to one question on a page of its own, laid out the same everywhere (`screens::page::sheet`): on a desk the question left and the answer right, on a phone the answer below and the main button under the thumb. It is the question setup asks, from the same code: `choices.rs`, `connecting.rs`, `form.rs`.

- The browser's Back leaves what was opened last, as in setup: a folder that was looked into, then the page of the folders, then Settings (`Model::step_out`).
- Nothing is saved while somebody chooses, except what is one press by itself, such as trusting a person. *Save* is dead until something changed, and leads back with one word: *Saved.*
- What cannot be taken back asks once more, in place, with what is lost and what is not. The harmless answer has the keyboard, and the whole question comes into the window (`ask_first`). The other one is in ink like any main button: red still means moving.
- What the screen changes at once, it changes back when the server says no, and says why.
- An order is two buttons beside each line, not something to drag.
- What one connection has several of, such as news servers, is a list with one line each: its address, and what is different about it. Only one is unfolded at a time, with its fields and *Ask it earlier*, *Ask it later* and *Take this news server out*. What is wrong with one is said in its own fields, and unfolds it.
- Whoever adds a second downloader is shown at once which one goes first, because the new one goes last. Whoever takes one away reads how much is still on its way there, and that waiting for it saves fetching it twice.
- What keeps arrtery itself in order is under *You*: a backup each day, and in *About* whether there is a newer version. That one is no trouble and never amber: it is said once, with what to do about it, and only to whoever switched it on.
- *About* has one line that says exactly which arrtery this is, ready to be copied into a report.

## A press answers at once

Whatever is pressed is done on screen before the server has heard of it: what was stopped, answered or forgotten leaves its list, a copy that was chosen is on its way, a chip is chosen. When the server says no, it comes back where it was, and why stands beside it in amber until they go somewhere else; a word that goes by itself after four seconds is not enough for that. `Model::settle` does this for every list, so that none of them can do it another way. An answer that was already on its way is not believed, because it was given before they pressed.

What can be done with one thing in a list is behind a press on it, as with an episode. Only one is unfolded at a time.

## What is going on

Activity has its things in the order somebody asks about them: what waits for a word from you, what moves, what is next in line, what is still looked for, what nobody ordered, what happened. Each says why it is where it is, and what is in the way comes before how long it takes. What is coming in says how long it takes, how much of it is here and how fast it comes: *4 minutes left, 1.9 GB of 3.1 GB, 4.9 MB a second*. After that the words say what is being done with it: checked, repaired, unpacked. What is still looked for has three lines for a show at most, and says how many titles are not shown. What would be deleted for a better copy is named before anybody says yes. Of what nobody ordered three are shown and then how many there are: whoever comes with a downloader of years has hundreds. One that arrtery cannot name has *Say what it is* as its button. That leads to a page that begins with a search for what its name seems to say, and for a show goes on to its seasons and episodes (`naming.rs`). The news stands under its days, each line with its time.

## Questions

There is one place for everything arrtery asks, whatever it is and wherever it is written down: a password, an episode, a folder without a name, things that vanished all at once, or whether to go on after three copies that were no good. They come one at a time, what holds something up first, and always the same way: the question as the first words, what it is about, the answers, *Ask me later*. What it is about stands between two hairlines, not on a panel. How many are *to go* does not count those that were put off. Each answer says under it what it will do. Where the guesses may all be wrong, as with an episode, the last of them is *Another episode* and leads to all there are. An answer brings the next question. One amber line leads there, from Home and from Activity, and says the first of them in words: *Everything Maud Buried needs a password.* It is one line, however many there are, and it counts titles and not files: *Two titles need a word from you.*

Many videos of one season are one question. *Is this what they are?* lists each with what it says on the disk, in grey, and what it would be, and one button takes them all: *Yes, all 8*. A line unfolds under the thumb when it is wrong, and has the same answers there as a question about one. What nobody can guess is not in the button, which then says *Take these 7*, and is what is asked next. More than six are folded behind *Show all*, because whoever trusts the first ones need not scroll past the others. When there is one thing to say about all of them, such as by which list they are counted, one is asked about, and the page says that the answer is for all.

## Requests

For a thumb: the poster, who asked and when, what it is, what it takes and what is free, and then *Yes* and *No* across the whole width. *Smaller or sharper* unfolds look and size, and the button then says what it gives: *Yes, in 1080p, small*. What does not fit is amber, and still the owner's to say. Of a show it says how long it is, *19 seasons, 456 episodes*, and a yes can be to less of it: *Yes, the latest season*. The people who ask stand below, because after the third yes to somebody one wants to say it once.

## Who is watching

What is watched right now is on Home, after what waits for an answer: who, what, how far, in which room, and how it gets there in words: *Played as it is*, *The picture is converted. The tablet cannot play this kind of video.* It goes on by itself between two words from the server. Which program it is, how fast, and from which address is behind a press: an address says where somebody is. When nobody watches, nothing is on its way and nobody asks, the page says so in a sentence, and that is all.

There are two charts, in `look/charts.rs`, and a third needs a question somebody really has. *Hours a day* has a column for each of the last 28 days, because four weeks have the same days in them. *By person* and *By title* are bars, longest first. All of them are in one quiet hue, since they only say how much; the day that is still running has the accent. The days are one stop for the keyboard and a screen reader, a slider that says *Tuesday 22 December: 3 h 52 min*; a mouse and a finger walk through them as well, and what they point at is written above. The number stands beside every bar, so nobody has to measure one.

## The first day

What was in the folders before arrtery came is not called new: until something arrives the front page says *Your library is here.* A show with an episode nobody can place is found from there too.

After setup the front page says how far it is, *412 of 1,596 recognised*, and fills with posters, newest first. It says that nothing is moved or changed, and that the page can be closed. When nobody outside answers, the bar loses its colour and the line under it says why and until when.

A folder nobody can name is one of the [questions](#questions): its name, what makes it unclear, and guesses as posters. So are the names of its first videos, because *final_v3_really.mp4* says at once what a folder does not. One press answers and the next one comes. *Ask me later* and *Leave it alone* are always there, and so is a search for what nobody guessed.

When a folder is full of the other kind, there is one question in place of all of those: *Did you swap the folders?*, with one button that swaps them.

## Asking

Something may lie in the folders that has no name yet. A search that would find it says so, and never that it is not there. On the first day that may be anything; later only what the words fit. Two titles of one name have their years.

The search in the library goes on below it: *Everything there is*. When more of the library fits than the window shows, one line above it says so at once: *Night Ferry, Nightjar and 2 more are not in your library*, with a button that leads there. One we have says so and leads to its page. One we do not have shows what it is, how much of it there is to ask for, and what that will take: *In 1080p, standard, about 39 GB*. What does not fit on the disk is said above the button. There is one main button, and it says what it gets.

On a title's page, asking and stopping are one choice: *Everything*, *Only new episodes*, *Nothing more*. What can be done with one episode unfolds under it, with what is really in its file: how sharp and large, which languages, where it is. One that is looked for can be left alone by itself: *Stop looking*. A list of copies says of each how sharp, how large, how old and from where it is, whether it is a torrent when somebody has both kinds of site, and in a sentence why it is or is not the one. The best has a check and the main button. Its raw name is there for those who read such names, last and quiet. Of a hundred that will not do, six are shown.

## Signing in

After a wrong password one quiet line says how to make another: *Somebody at the machine arrtery runs on can make a new one: arrtery owner reset. With Docker: docker exec arrtery arrtery owner reset.* There is no link to press, because arrtery has nobody to send it to. It names both, because a stranger at the door is not told how arrtery was installed.

## Subtitles

They stand under the facts about a copy, one line for each language: which it is, and in small words where it comes from, *In the file*, *Beside it, from arrtery*. What is missing stands among them, quieter, with why and when somebody looks again: *No Dutch ones. OpenSubtitles has none yet. Next look tomorrow at 10:00*. It is no trouble, so it is not amber. A disc may bring thirty languages: those that somebody wants have a line each, and the rest share one. *These are wrong* stands only beside those that arrtery put there.

*Choose subtitles myself* shows what arrtery sees, as with copies: the best has the check and the main button, and each says in a sentence how near it is to this file. What it is called comes last. The words of whoever hands them out stand at the end, linked, because they ask for that.

Whoever switches a language on in Settings reads right above *Save* how many videos that means and how long it takes. Everything else about subtitles is behind *More choices*, and nobody has to know that it is there.

## Before the app is there

The app is five megabytes, and a phone far from home needs half a minute for them. What it will say first is known after two small answers, so `web/index.html` says it meanwhile, where it will stand: at 1.6 megabits after about a second and a half. `ui/browser.mjs far` fails when it takes longer than two.

**The plain page** (`/plain`, `server/app/plain.blood`) is what is left when the app cannot load at all. It has our colours and the system's letters, needs no script, and does two things: signing in, and saying how everything is in the words of Settings. The page that waits for the app leads to it when the app does not come.

## Letters and numbers

Our font has the Latin alphabets. Everything else is drawn with the fonts of the browser or the system, which costs nothing to download: Japanese, Korean, Chinese, Cyrillic, Greek, Arabic, Hebrew, Thai and Hindi are looked at in `library-letters` and in Chromium. Arabic and Hebrew begin at the right by themselves. A poster drawn from a title breaks those lines where that script may be broken.

The words are English. What comes out soon is on the reader's own day: an evening in New York is a morning in Sydney. Numbers, dates and the time of day are written as the reader's browser or system says (`words::Habits`): *1,284* or *1.284*, *24 December* or *December 24*, *23:40* or *11:40 PM*.

## Words

- The [glossary](../GLOSSARY.md) names things. On screen a Snag, a Fault or an Order is never called that: say what happened.
- Write to one person, in the present, without exclamation marks. *arrtery is not answering. Check that it is running.*
- Say what happens next, and when: *Trying another one. Next look at 23:50.*
- Say what is safe: *Nothing is deleted.*
- A sentence is made for what it is about, not put together from its name: nobody connects *your Messages*.
- Amber needs somebody. A part that is not built yet, or an empty page, is said calmly (`parts::calm`).
- Buttons say what they do, and the harmless one as well: *Keep looking after films*, not *Carry on*. For example: *Connect*, *Use /media/tv*, *Continue with English and Dutch*. A path in one is cut in the middle, because its end matters most.
- Numbers as people say them: *about 3 GB an hour*, *4 minutes left*, *tomorrow*, *on Monday*. Disks count in thousands, as they are sold.
- `said` from the server is shown as it is.

## The mark

An upright drop of blood with a play button cut out of the middle. The app and the page that waits for it share `ui/app/assets/mark.svg`, drawn in the colour of the words beside it. On the red tile the drop is white. `assets/icon.svg` has rounded corners and `assets/icon-180.png` leaves the corners to the phone. At 16 pixels the triangle is four pixels wide and still a triangle.

Icons are drawn for arrtery on a 24 grid with one round pen, 1.8 wide.

## Looking at it

```sh
ui/shots.py --build    # all of it: the drawings, the browser build, and Chromium using it. ./dev ui does this
ui/shots.py --quick    # only the drawings: every screen, both themes, phone and desk
./dev look             # the app with example data on http://localhost:4749, in a browser of your own
./dev look --fresh     # the same, from the first step of setup, and then a first day that takes half a minute
```

`arrtery-proof home` (in `$CARGO_TARGET_DIR/debug`) draws only what has "home" in its name, and `ARRTERY_SIZE=320x568` draws it at that size.

`arrtery-proof` fails when something on a screen has no name or the wrong role, has too little contrast, is too small to press, is cut short with nothing else saying it, or runs past the window. It cannot see ugly. Look at the pictures.
