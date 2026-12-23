# How arrtery looks and speaks

For a household, not for a server room. Somebody opens it on a sofa to see whether tonight's film is there. So:

1. **It speaks in sentences.** Every screen opens with one: *Salt and Satellites is ready to watch.* *Sam and Noor asked for something.* *Everything works.* Not a title, not a row of numbers. If a screen has nothing to say, that is what it says. The library counts itself: *318 titles are in your library.*
2. **Posters are the decoration.** They bring the colour; everything else keeps out of their way. The page takes its light from the poster it is about. No cards, no panels, no grey boxes: space and a hairline are enough.
3. **Red means it is moving.** The accent is for what is alive right now: a download, somebody watching, the step you are on. Never a button, never an error. When nothing moves, nothing is red.
4. **Trouble is amber and has words.** What went wrong, that nothing is lost, and what to do. Never a code, never colour alone. It comes before how long something takes. Trouble that mends itself is no trouble: it has a clock and says when it goes on, in Settings only.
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

A beating dot means something is alive; three dots in a button mean it is being worked on. Nothing moves on its own to look busy, and nothing moves on the first frame. Reduce Motion is Rune's to honour, and it does.

## Without a mouse, without a server

The navigation comes first for the keyboard and the screen reader. A new screen, and every question of setup, begins with its first words: they get the focus, and the browser's tab gets its name. Going back to the library leads to the card you came from. All of it is in `Model::settle_in`, in one place, so that no way of getting somewhere can forget it.

What is on screen stays when the server does not answer, with one line above it: *arrtery is not answering. This is from 23:40. Trying again.* Only a search never shows what was found for other words.

A slow start shows how far it is, says after five seconds what it is doing, and begins again when the line breaks in the middle.

## Setup

One decision to a screen: the question, why it matters in a sentence, the answer, and one way on. What a connection needs is drawn from the part's own settings. Only what is needed shows; the rest is behind *More choices*. Everything is tried before it is kept, and what is wrong is said under the field it is about. Where skipping is allowed the button says what you are choosing (*I don't have one yet*), not *Skip*. Look and Size are shown as what they cost: gigabytes an hour, and how many hours fit on the disk.

On a desk the other half of the window shows how the pieces fit together, from finding to watching, with the one we are talking about lit and the finished ones filled in. It is the whole idea of arrtery on one line.

## Words

- The [glossary](../GLOSSARY.md) names things. On screen a Snag, a Fault or an Order is never called that: say what happened.
- Write to one person, in the present, without exclamation marks. *arrtery is not answering. Check that it is running.*
- Say what happens next, and when: *Trying another one. Next look at 23:50.*
- Say what is safe: *Nothing is deleted.*
- Buttons say what they do: *Connect*, *Use /media/tv*, *Continue with English and Dutch*.
- Numbers as people say them: *about 3 GB an hour*, *4 minutes left*, *tomorrow*, *on Monday*. Disks count in thousands, as they are sold.
- `said` from the server is shown as it is.

## The mark

A lower-case *a* whose bowl is a play button. `assets/icon.svg` is the mark on its tile, `assets/icon-180.png` the same without rounded corners for phones that round it themselves, `look::icons::MARK` the mark alone. At 16 pixels the triangle is four pixels wide and still a triangle.

Icons are drawn for arrtery on a 24 grid with one round pen, 1.8 wide.

## Looking at it

```sh
ui/shots.py --build    # all of it: the drawings, the browser build, and Chromium using it. ./dev ui does this
ui/shots.py --quick    # only the drawings: every screen, both themes, phone and desk
./dev look             # the app with example data on http://localhost:4749, in a browser of your own
./dev look --fresh     # the same, from the first step of setup
```

`arrtery-proof home` (in `$CARGO_TARGET_DIR/debug`) draws only what has "home" in its name, and `ARRTERY_SIZE=320x568` draws it at that size.

`arrtery-proof` fails when something on a screen has no name or the wrong role, has too little contrast, is too small to press, is cut short with nothing else saying it, or runs past the window. It cannot see ugly. Look at the pictures.
