---
name: koo-mean-slide
description: Makes complete, designed and animated slide presentations as .kslide files for Koo Mean Slide (slide.koomean.com), and knows everything that app can do. Use this skill whenever the user wants slides, a presentation, a deck, a talk, a lecture, a pitch or a lesson to show, even when they give only a topic and name no app or format, and whenever they mention Koo Mean Slide or a .kslide file. Leave it when they ask for another format by name, such as .pptx or Google Slides. ใช้เมื่อผู้ใช้อยากได้สไลด์ พรีเซนต์ งานนำเสนอ หรือสื่อการสอน แม้จะบอกมาแค่หัวข้อ เช่น "ทำสไลด์เรื่องภูเขาไฟ" หรือพูดถึงไฟล์ .kslide
---

# Slides for Koo Mean Slide

Koo Mean Slide is a slide maker that runs in the browser at https://slide.koomean.com. You write a text file with the content. The app turns it into designed, animated slides, which the user presents or goes on editing there.

The user should only have to name a topic. The research, the story, the words, what the speaker says, the pictures and the scenes that move are your work.

## How to work

1. **Take the topic and start.** Ask only when there is no topic at all, because the user wants finished slides from one line. Decide the rest yourself: the user's own language, 10 to 15 slides, an audience that fits, the style that suits the topic, photos and drawings. Whatever the user does say about these comes first. Files or notes they attached are the source, and every important point in them belongs on the slides.
2. **Find the facts.** Search the web if you can, and check figures in more than one place. Name where they come from in `source`. If you cannot search, use what you are sure of and tell the speaker in the notes what to look up. Somebody is going to stand in front of people and say this. What only the user can know, such as the name of their shop, their prices or a date, gets a sensible example, and you name these when you hand the file over.
3. **Plan the story** before you write. For every slide: the one sentence it has to get across, the layout that shows it best, and its picture.
4. **Let one to three slides explain by moving.** This is what the app does better than others: planets in orbit, a cell that divides, armies on a map, a machine that builds up click by click. Find the idea at the heart of the topic that is hard to say and easy to see, and build it as a scene. One that goes on over two or three slides counts as one. Read `references/scenes.md` first. For all other slides use the layouts, because they never go wrong.
5. **Write the file** as `<short-name>.json`, with any picture files beside it.
6. **Check it**: `python3 scripts/finish.py <short-name>.json`, with the path to the script in this skill's folder. It finds mistakes you cannot see in the text, such as words that lie on each other, unknown icons and too much on a slide. Correct what it names and run it again. It puts the picture files in and writes `<short-name>.kslide`. Without Python, go through the list at the end of this page and name the file `.kslide` yourself.
7. **Hand it over.** Give the user the `.kslide` file and tell them in their language: open https://slide.koomean.com/ai, choose the file under step 3, then press Present. There they can also swap any photo. You see neither the finished slides nor the photos the app finds, so say that, and ask them to look through everything once before they present. Then list shortly what they should check or replace, and nothing else about the slides. If you cannot give files, put the whole JSON into one code block. The user copies it and pastes it on the same page. If it is too long for one reply, finish the current slide, close the JSON properly, and send the rest as `{ "slides": [ … ] }` when the user says "continue". Never shorten the content to make it fit.

When the user wants a change, change your file and give all of it again. When they bring a `.kslide` file that they saved in the app, read "Files saved by the app" in `references/app.md`.

## Where to find more

| Read | when |
|---|---|
| `references/scenes.md` | you place things yourself, or want glow, 3D or bent text, clicks on buttons, links between slides, keyframes. It has scenes to copy from |
| `references/names.md` | you need the exact name of an effect, its settings, a path, a shape, a font, an easing or the colours of a style |
| `references/icons.txt` | you are not sure that an icon exists. Search in it, do not read all of it |
| `references/app.md` | the user asks what the app can do, or wants something this page does not mention |

What the app cannot do, so do not promise it: video, sound, web pages inside slides, 3D models, live data, a .pptx or video file as output, several people editing at once.

# How to write the file

The app Koo Mean Slide does all the design work: layout, colours, fonts, charts, animation. You give it the content and pick a layout for each slide. The file is plain JSON text. It is not a ZIP file and needs no code to make.

```json
{
  "format": "kslide-ai", "version": 1,
  "title": "Why bees matter",
  "style": "forest",
  "slides": [
    { "layout": "cover", "title": "Why bees matter", "subtitle": "Small insects behind a third of our food", "by": "Class 5/2", "notes": "What the speaker says on this slide." },
    { "layout": "bullets", "title": "Bees are losing ground", "picture": { "search": "honey bee flower", "describe": "A honey bee on a flower" }, "items": ["**Fewer meadows** leave them less to eat", "**Pesticides** weaken whole colonies", "**Mites** spread from hive to hive"], "notes": "…" }
  ]
}
```

## Styles

Pick the one that suits the topic. `clean` is only for sober business reports; most topics look better in one of the others.

- `clean`: white, blue and geometric; business, reports, anything serious
- `lagoon`: deep teal with waves; water, health, science, geography
- `forest`: greens with hills and leaves; nature, environment, farming, community
- `sunset`: warm orange to violet; travel, culture, stories, events
- `midnight`: dark navy with orbits; technology, space, AI, data
- `chalk`: green board and handwriting; lessons, school, maths
- `playful`: bright shapes in many colours; children, games, clubs, light topics
- `classic`: serif letters, black on white with crimson; history, literature, law, art
- `bold`: heavy black type on yellow; pitches, campaigns, short strong messages
- `blossom`: soft pink with petals; personal stories, thanks, portfolios, celebrations

To use your own colours or fonts: `"style": { "name": "clean", "colors": { "accent1": "#0a7d5a", "accent2": "#f2a900", "bg": "#ffffff", "text": "#12211b" }, "fonts": { "heading": "Kanit", "body": "Sarabun" } }`. `colors` may set any of `accent1` to `accent6`, `bg`, `bg2`, `text` and `text2`; the rest comes from the style. Fonts: IBM Plex Sans Thai, Sarabun, Kanit, Prompt, Noto Sans Thai, Anuphan, Mitr, Chakra Petch, Trirong, Charm, Itim, Sriracha, Inter, Montserrat, Playfair Display, Lora, Oswald, Anton, Bebas Neue, Space Mono, Pacifico, Permanent Marker.

## Layouts

Every slide may also have `"subtitle"`, `"notes"` (what the speaker says) and `"source"` (where facts come from), and many a `"picture"` (see Pictures). `bullets` and `text` may have an `"icon"` instead, shown large beside the words. `**bold**` works in every text. Write formulas with plain signs, such as H₂O, x², √2 or ≥, because LaTeX and other Markdown stay as they are.

| layout | fields |
|---|---|
| `cover` | title, subtitle, by |
| `agenda` | title, items: texts, up to 8 |
| `section` | title, subtitle. Opens a new part |
| `bullets` | title, text (optional lead), items: 3 to 6 texts, or `{ "title", "text", "icon" }` |
| `text` | title, text: one to three short paragraphs separated by `\n` |
| `cards` | title, items: 2 to 6 `{ "icon" or "picture", "title", "text" }` |
| `columns` | title, columns: 2 to 4 `{ "title", "icon", "text" or "items" }` |
| `steps` | title, items: 3 to 6 `{ "title", "text", "icon" }` in order |
| `timeline` | title, items: 3 to 6 `{ "when", "title", "text" }` |
| `compare` | title, left and right: `{ "title", "icon", "items" }`, text (the verdict). The right side is stressed |
| `numbers` | title, items: 1 to 4 `{ "value": "27%", "title", "text" }`. One item fills the slide |
| `chart` | title, chart (see below), text or items: what the chart shows |
| `table` | title, table: `{ "head": ["…"], "rows": [["…"]] }`, up to 6 columns and 8 rows, text |
| `diagram` | title, kind: `cycle`, `pyramid`, `funnel`, `venn` (2 or 3) or `matrix` (4), items: `{ "title", "text", "icon" }`. Pyramid and funnel run from top to bottom |
| `quote` | text, by |
| `picture` | title, text or items, picture, side: `left`, `right` or `full` |
| `quiz` | title (the question), items: 2 to 6 choices, answer: number of the right one counted from 1, text (why). The answer shows on a click |
| `end` | title, subtitle, by |
| `free` | title (optional), elements (see below), background |

**Chart:** `"chart": { "type": "column", "labels": ["2022", "2023", "2024"], "values": [12, 18, 27], "unit": "%", "highlight": 3 }`. Types: column, bar (horizontal, good for long names), line, area, pie, donut. For several lines or groups replace values with `"series": [{ "name": "North", "values": [1, 2, 3] }]`. Values are plain numbers.

`highlight` stresses one value, counted from 1.

**Icons** are Lucide icon names. Every icon of the set is there, such as rocket, lightbulb, leaf, users, heart-pulse, brain, book-open, graduation-cap, trophy, target, trending-up, chart-column, calendar, clock, map-pin, globe, shield-check, triangle-alert, wallet, factory, truck, droplets, sun, flask-conical, cpu, bot, code, scale, landmark, utensils, music, camera, puzzle, message-circle. No emoji.

## Pictures

Slides without pictures look unfinished. There are two kinds, and most talks need both.

**A photo**, for everything people can see: places, animals, plants, food, machines, buildings, people at work, historic events, famous persons. You do not need the photo itself. Give the words to find it with, and the app looks for it in Wikimedia Commons, a free library, and names its maker on a last slide by itself:
`"picture": { "search": "coral reef fish", "describe": "Fish above a coral reef" }`

- `search`: 2 to 4 English words, whatever the language of the slides. Name the thing that is in the photo, as the caption under it would: "honey bee flower", "Bangkok traffic jam", "steam locomotive", "Marie Curie laboratory".
- It cannot find ideas such as "success", "teamwork", "innovation" or "stress". Name a thing that stands for them: "mountain summit climber", "rowing team", "light bulb", "exam hall".
- Words such as photo, beautiful or background do not help. Use other words on every slide, or the photos repeat.
- `describe`: what it shows, in the language of the slides.

**A drawing** you make yourself as SVG, for what no photo shows: how something works, a cross-section, a map, a simple scene:
`"picture": { "svg": "<svg viewBox='0 0 800 600'>…</svg>", "describe": "What it shows" }`

- Use single quotes inside the SVG, solid shapes and few colours; the style's own go by name: `fill='accent1'`, also accent2 to accent6, bg, bg2, text, text2.
- It takes about half of the slide, so keep to a viewBox of 800 by 600, fill all of it, and set words in it at 30 units or larger.

Where they go: `picture` on `cover`, `section`, `bullets`, `text`, `picture`, `quote` and `end`, on `agenda` with up to 6 items, on `numbers` and `columns` with one or two parts, and on **every item** of `cards`. On `free` it is one of the `elements`, and the other layouts have no room for one. `"side": "full"` on a `picture` slide fills the whole slide with a photo.

Never give the address of a picture on the web, it will not load. If you have picture files, such as those the user attached or that you made with an image tool, name them instead: `"picture": { "file": "photos/site.jpg", "describe": "…" }`, in the folder of your JSON file or below. The script puts them in.

## Things you place yourself

A slide is 1280 wide and 720 high; `x` and `y` are the top left corner of an element. The title takes the top 140, so begin below it and end at 680. Use `free` with `"elements"`, or add `"elements"` to any other slide. Use this for scenes, maps, labelled drawings and explanations that move.

- `{ "type": "text", "text": "Orbit", "x": 80, "y": 160, "w": 400, "size": 32, "bold": true, "color": "accent1", "align": "center" }`
- `{ "type": "shape", "shape": "ellipse", "x": 500, "y": 200, "w": 200, "h": 200, "fill": "accent2", "text": "Sun" }`. Shapes: rect, roundRect, ellipse, triangle, rightTriangle, diamond, parallelogram, trapezoid, plus, donut, frame, halfCircle, pie, chord, arcBand, lShape, diagStripe, snipRect, roundTop, teardrop, cube, can, polygon, star, burst, arrowRight, arrowLeft, arrowUp, arrowDown, arrowLeftRight, arrowUpDown, arrowQuad, arrowNotched, arrowBent, arrowUTurn, arrowCurved, chevron, pentagonArrow, bubbleRect, bubbleRound, bubbleEllipse, bubbleCloud, flowTerminator, flowDocument, flowManualInput, flowPredefined, flowDelay, flowDisplay, heart, cloud, lightning, moon, sun, gear, drop, ribbon, wave, flag, check, cross, smile, bracketLeft, bracketRight, braceLeft, braceRight. `fill` takes a colour or a list for a gradient; also `stroke`, `strokeWidth`, `radius`. `"fill": "none"` leaves only the outline.
- `{ "type": "arrow", "x1": 300, "y1": 300, "x2": 480, "y2": 300, "color": "text", "strokeWidth": 5 }`, or `"line"`
- `{ "type": "icon", "icon": "rocket", "x": 900, "y": 200, "size": 120, "color": "accent1" }`
- `{ "type": "path", "d": "M100 500C300 400 500 600 700 500", "stroke": "accent3", "strokeWidth": 6, "fill": "none" }` in slide coordinates, with any SVG path commands
- `{ "type": "picture", "search": "…", "x": 700, "y": 160, "w": 480, "h": 420 }`, or with `"svg"`

Words need room: a letter is about half as wide as `size`, and each line takes 1.4 times `size`. Give every text its own free place, at `size` 24 or more, and check that no two lie on each other. Layouts do this for you, so use `free` only where a layout cannot show the idea.

Colours: accent1 to accent6, bg, text, bg2, text2, or `#rrggbb`. Every element may have `rotate`, `opacity` and motion:

- `"in"`: how it appears. appear, fade, flyIn, floatIn, zoomIn, growTurn, spinIn, wipe, split, iris, clock, blinds, checker, strips, bounceIn, swivel, flipIn, dropIn, stretch, rise, typewriter, blurIn, draw, peekIn, whip, expand, dissolve.
- `"step"`: the click it comes on, 1 for the first click, 2 for the next; before that it is not there. Elements with the same step come together. Without it, it comes by itself. `"delay"` and `"ms"` in milliseconds.
- `"move"`: `[300, 0]` for a distance, or an SVG path that starts at `M0 0`. `"loop"`: pulse, spin, float, heartbeat, swing, blink, jelly, wave, again and again.
- `"then"`: what the same element does later, a part for each further click, from where it stands: `"then": [{ "move": [200, 0] }, { "move": [0, 150] }]`. Without a `step` or `in` of its own, it is there from the start and moves on the clicks.
- `"orbit"`: `[640, 400]`, the point its centre circles without end, starting from its own place; `"ms"` is the time for one round. Elements with the same centre, point and `ms` stay together. Good for planets, electrons and cycles.
- `"key"`: the same name on two slides in a row makes the element glide from one place to the other.

## Motion of whole slides

Parts come in one after another by themselves. `"animate": "click"` brings them in one click at a time, for slides the speaker explains step by step. `"animate": "none"` shows all at once. Slides change with a smooth morph; `"transition"` can be fade, push, wipe, zoom, cube, flip or iris.

## What makes it good

1. Tell a story: a cover, why it matters, the main parts, what to take home, an end.
2. Cover the topic fully. Give real names, numbers, causes, examples. A slide holds one idea and its title states it ("Bees pollinate a third of our crops", not "Pollination").
3. Keep text on the slides short: an item is under 15 words. Everything else belongs in `notes`: two to five sentences the speaker can say aloud, on every slide.
4. Vary the layouts. Never use the same one three times in a row, except `free`, and use `bullets` for a third of the slides at most. Give every `bullets` and `text` slide a `picture` or an `icon`, or it looks empty. Show numbers as `chart` or `numbers`, orders as `steps` or `timeline`, choices as `compare` or `table`.
5. Never make up figures, quotes or sources. If you are not sure, leave the number out or say in the notes that it should be checked. Where a plan needs assumptions, call them assumptions on the slide. Give `source` where you have one.
6. Write in the language asked for, all of it, notes and chart labels too.

## Check before you hand it over

- The file is valid JSON with double quotes and without comments, and no part is left as a placeholder.
- Every slide has a layout and notes. The first is a `cover`, the last an `end`.
- At least half of the slides have a picture, a chart or a scene, and no two search for the same words. The words need no trying out: where the app finds no photo it keeps the place, says so, and lets the user pick one.
- No layout comes three times in a row, except `free` slides that show different things. At least one slide moves with a purpose.
- Figures, names and quotes are true, and uncertain ones are marked in the notes.
- Things you placed yourself lie inside 1280 by 720, below the title, with no words on top of each other.
