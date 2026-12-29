# Scenes, looks and motion

Everything here goes into the `elements` of a slide. The guide shows the basic kinds. This part has the rest.

- [Plan a scene](#plan-a-scene)
- [Fields every element may have](#fields-every-element-may-have)
- [More about each kind](#more-about-each-kind)
- [Effects on letters](#effects-on-letters)
- [Time: when things happen](#time-when-things-happen)
- [Movement](#movement)
- [One thing that does several things](#one-thing-that-does-several-things)
- [Clicks and links](#clicks-and-links)
- [Whole slides](#whole-slides)
- [Scenes to copy from](#scenes-to-copy-from)

## Plan a scene

You cannot see the slide while you write, so work with numbers. This is what makes scenes come out right:

1. Say in one sentence what the audience understands after the last click. Whatever does not serve that stays out.
2. Divide the slide first. The canvas runs from 0 to 1280 and from 0 to 720. With a title, use the part from y 140 to 680 and x 72 to 1208. Without one, use everything. Give each thing its rectangle, for example the drawing from x 72 to 760 and the words from x 800 to 1208. The `source` of the slide stands in small type at the foot, from x 72 to 1088 and from y 640 to 666, or from y 617 when it takes two lines. Keep that strip free.
3. Later elements lie on top of earlier ones. So write the background first, then arrows, then things, then labels.
4. Compute places instead of guessing them. Parts of a row: x = 72 + i × (width + gap). Parts of a circle: x = cx + r × cos(a) − w ÷ 2, y = cy + r × sin(a) − h ÷ 2.
5. Words need room. A letter is about half as wide as `size`, Thai letters as well when you leave out the vowels and tones above and below. A line is 1.4 × `size` high. `size` 24 is the least for labels, 30 and more reads better.
6. One thing moves at a time, or things that belong together. Two to five clicks are enough for one scene. Things that move all the time are slow and small, or nobody listens to the speaker.
7. The slide has to make sense when everything has come in, because that is what a PDF shows.

Take colours from the style (`accent1` to `accent6`, `bg`, `bg2`, `text`, `text2`), so the scene belongs to the other slides. Mix them with white, black or `#rrggbb` only for things with a colour of their own, such as the sun or blood.

## Fields every element may have

| Field | What it does |
|---|---|
| `x`, `y`, `w`, `h` | place and size in px. Lines and arrows have `x1`, `y1`, `x2`, `y2` |
| `name` | a name of your own, so that `on` can point at it |
| `rotate`, `skewX`, `skewY` | degrees, clockwise |
| `flip` | `x`, `y` or `both` |
| `opacity` | 0 to 1 |
| `shadow` | `true`, a colour, or `{ "dx": 0, "dy": 8, "blur": 24, "color": "#00000055" }` |
| `glow` | a colour that shines around it |
| `glass` | `true` for a frosted pane that blurs what lies behind it, or `{ "blur": 14, "tint": "#ffffff2e" }`. Good for words on a photo |
| `blur` | px |
| `blend` | `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `soft-light` |
| `link` | see [Clicks and links](#clicks-and-links) |
| `describe` | what it shows, for people who cannot see it |
| `key` | the same key on two slides in a row lets it glide and change from one form to the other |

## More about each kind

**Text**: `size`, `bold` or `weight` (100 to 900), `italic`, `underline`, `align`, `valign`, `lineHeight`, `letterSpacing` (0.1 is wide), `font`: `heading`, `body` or the name of a font. A list of colours in `color` blends over the letters, `angle` turns it. `fill`, `stroke` and `radius` put a box behind it. `curve`: −100 to 100 bends it, positive like a bridge, negative like a bowl; also `{ "type": "wave", "amplitude": 0.4, "cycles": 2 }` and `{ "type": "rise", "angle": 12 }`.

**Shape**: `fill` is a colour, a list for a gradient with `angle` (0 from left to right, 90 from top to bottom), or `none`. `stroke`, `strokeWidth`, `dash`: `dash` or `dot`. `radius` for the corners of a rectangle in px. `adjust` for the settings of a shape. `text` stands in the middle, `textColor` colours it.

**Line and arrow**: `arrow`: `end`, `start` or `both`. `bend`: px by which it bows, to the left of its direction, so an arrow that runs to the right bows upwards; a negative number bows it to the other side. `"elbow": true` leads it around corners. `dash` as for shapes.

**Path**: `d` in slide coordinates, with every SVG command. With `x` and `y` it moves as a whole. Use it for coasts, rivers, hills, cells, organs, curves of functions.

**Picture**: `search`, `svg`, `data`{{FOLDER}} or `file`{{/FOLDER}}, cropped to its box. `radius` rounds it, `"shape": "circle"` or any other shape cuts it out. `filters`: `{ "brightness": 1.1, "contrast": 1, "saturation": 0.4, "grayscale": 1, "sepia": 0.5, "blur": 0, "hue": 0 }`.

**Chart**: `{ "type": "chart", "chart": { … }, "x": 700, "y": 160, "w": 500, "h": 400 }` with the same fields as the layout `chart`. At least 420 by 260.

**Group**: `{ "elements": [ … ], "name": "engine" }`. What is in it keeps slide coordinates and may have motion of its own, while the group moves, turns and links as one. Use it for a car with wheels that turn, or a label that travels with its thing.

## Effects on letters

`"effects"` takes a name, a list of names, or an object with settings. For titles and single words, one effect on a slide.

| Name | Settings and usual values |
|---|---|
| `neon` | `color`, `intensity` 0 to 1. On dark backgrounds |
| `outline`, `hollow` | `color`, `width` 2. `hollow` leaves only the outline |
| `shadow` | `dx` 0, `dy` 6, `blur` 14, `color` |
| `echo` | copies behind it: `dx` 5, `dy` 5, `count` 4, `color` |
| `3d` | `depth` 10, `angle` 45, `color` |
| `glitch` | `offset` 4, `colorA`, `colorB` |
| `glass` | `tint`, `opacity` 0.4, `shine` 0.6 |
| `highlight` | a marker behind the words: `color`, `padding` 10, `radius` 8 |

## Time: when things happen

Without any of these, an element is there from the start. With an `in` or a `step` it is not there before its time comes: a `step` alone lets it fade in on that click. For something that is there from the start and moves on a click, see [One thing that does several things](#one-thing-that-does-several-things).

| Field | What it does |
|---|---|
| `in` | the way it appears. All of them with their settings are in {{NAMES}} |
| `from` | the side it comes from: `left`, `right`, `top`, `bottom`, `upLeft` … |
| `step` | the click it waits for: 1, 2, 3. Elements with the same step come on the same click |
| `delay` | ms to wait after that click, or after the slide came. This is how things follow each other within one click |
| `ms` | how long it takes. It belongs to the first of these the element has: `in` or the fade that comes with `step` (usually 600), `move` (1600) or `keys` (1500), `emphasis` or `loop`. The others keep their usual time |
| `ease` | the feel of it: `backOut`, `easeInOut`, `spring`, `linear` … |
| `by`, `stagger`, `order` | text that comes letter by letter, word by word or paragraph by paragraph |
| `emphasis` | an effect once, after it has come: `pulse`, `tada`, `shake`, `flash` … |
| `loop` | an effect again and again: `float`, `pulse`, `spin`, `swing`, `heartbeat` … |
| `out` | the way it goes. Without `until` it goes by itself after a moment, or when its movement is over |
| `until` | the click that takes it away. For things that make room for others |
| `then` | what the same element does on later clicks |
| `options` | the settings of the effect |

## Movement

An element rests at its `x` and `y`. Movement starts there. An element that comes in does that first and moves when it has come, so nothing has to be added up. Only `orbit` starts at once.

- `move`: a distance `[300, 0]`, several places `[[0, 0], [200, 0], [200, 120]]`, the name of a path such as `arcUp`, or an SVG path that starts at `M0 0`. It stays where it arrives. `"orient": true` turns it into the direction it goes. `"repeat": 3`, `"repeat": "loop"` or `"repeat": "until click"`, and `"alternate": true` for there and back.
- `orbit`: `[cx, cy]`, once around that point in `ms`, without end.
- `keys`: exact movement by keyframes. Each property has a list of `[time, value]` or `[time, value, easing]`, with times from 0 to 1 of `keysMs`:
  `"keys": { "x": [[0, 0], [0.5, 240, "easeOut"], [1, 0]], "rotate": [[0, 0], [1, 360]] }, "keysMs": 4000, "repeat": "loop"`.
  Properties: `x` and `y` (px away from its place), `scale`, `scaleX`, `scaleY`, `opacity` (1 is as it is), `rotate`, `rotateX`, `rotateY`, `skewX`, `skewY` (degrees), `blur` (px), `brightness`, `saturate`, `fill`, `stroke`, `textColor` (colours), `draw` (0 to 1, how much of an outline is drawn), `letterSpacing`.

Loops with `repeat` have to end where they began, or they jump.

## One thing that does several things

`then` is a list of what an element does later, after its own `in` and `move`. Each part waits for the next click and begins where the element stands by then. So an army marches on, a ball goes from hand to hand, a part is shown, stressed and put back:

`{ "type": "icon", "icon": "truck", "x": 90, "y": 300, "size": 80, "then": [{ "x": 560, "y": 300 }, { "move": [0, 160], "ms": 900 }, { "step": 4, "emphasis": "tada" }, { "out": "fadeOut" }] }`

- A part takes `move`, `orbit`, `keys`, `emphasis`, `loop`, `out` and `in`, with `ms`, `delay`, `ease` and the other fields of motion. Instead of `move`, `x` and `y` give a new place on the slide for its top left corner, and it goes there straight. What stands in one part happens at the same time, such as a `move` and a change of colour by `keys`.
- `step` is the number of the click on this slide, for a part that does not follow on the next one. Here the third click is left to something else. Parts with the same `step` follow each other within that click. Let several elements move on one click by giving their parts the same `step`.
- The truck has neither `in` nor `step` of its own, so it is there from the start and drives off on the first click.
- When the element itself waits for a click on something with `on`, each further click on that thing brings the next part. With `"on": "button"` in a part, this part and those after it wait for clicks on the button.

## Clicks and links

- `"on": "button"`: the element comes when the one with `"name": "button"` is clicked, as often as somebody likes and in any order. Good for a map with places to press, a quiz, or labels that show on demand. A `step` beside `on` counts the clicks on that thing, so 2 comes on the second one.
- `"link"`: `"next"`, `"prev"`, `"first"`, `"last"`, the number of a slide counted in your file, or an address with `https://` or `mailto:`. With `"hidden": true` on a slide, only a link leads there. So a menu can open details, and these link back.

Say in the notes what can be clicked, because the speaker cannot tell by looking. Pictures and PDF do not show what waits for a click on something, so do not hide anything there that a handout needs.

## Whole slides

- `"transition"`: a name or `{ "type": "push", "direction": "up", "ms": 900 }`. The usual one is `morph`: what has the same `key` on both slides glides over, so one drawing can grow from slide to slide, or the view can zoom into a detail.
- `"advance"`: 5 goes on by itself 5 seconds after the last movement. For the whole deck, `"loop": true` beside `"slides"` starts again after the end, and `"slideNumbers": true` shows numbers.
- `"background"` on `free`, `cover`, `section` and `end`: a colour, or a list of two or three for a gradient. The title, the source and all words you place without a `color` turn light or dark by themselves, so that they can be read on it.
- `"hidden": true` leaves a slide out of the show.

## Scenes to copy from

Each of these is one complete slide, except the pairs. Take the way they are built, not the topic.

### Things in orbit

```json
{ "layout": "free", "title": "Inner planets race around the Sun", "background": ["#050816", "#101a3c"],
  "elements": [
    { "type": "shape", "shape": "ellipse", "x": 500, "y": 280, "w": 280, "h": 280, "fill": "none", "stroke": "#5b6ea8", "strokeWidth": 2, "dash": "dot" },
    { "type": "shape", "shape": "ellipse", "x": 400, "y": 180, "w": 480, "h": 480, "fill": "none", "stroke": "#5b6ea8", "strokeWidth": 2, "dash": "dot" },
    { "type": "shape", "shape": "ellipse", "name": "sun", "x": 580, "y": 360, "w": 120, "h": 120, "fill": ["#ffe27a", "#ff9d2e"], "glow": "#ffb347" },
    { "type": "shape", "shape": "ellipse", "x": 620, "y": 260, "w": 40, "h": 40, "fill": "#e8c08a", "orbit": [640, 420], "ms": 6000 },
    { "type": "shape", "shape": "ellipse", "x": 616, "y": 156, "w": 48, "h": 48, "fill": ["#6cc6ff", "#2f7de1"], "orbit": [640, 420], "ms": 12000 },
    { "type": "text", "text": "**Mercury**: once around in 88 days", "x": 72, "y": 250, "w": 270, "size": 28, "color": "#ffffff", "step": 1, "in": "floatIn" },
    { "type": "text", "text": "**Earth**: once around in 365 days", "x": 940, "y": 250, "w": 268, "size": 28, "color": "#ffffff", "step": 2, "in": "floatIn" }
  ],
  "notes": "Let the planets move for a moment. First click: Mercury. Second click: Earth. Ask why the inner one is faster." }
```

### A process that builds up click by click

```json
{ "layout": "free", "title": "Water never stops travelling",
  "elements": [
    { "type": "path", "d": "M790 660L980 330L1070 440L1130 380L1208 500V660Z", "fill": "#7d8b7a" },
    { "type": "path", "d": "M72 600C260 560 420 640 640 600S1010 560 1208 600V690H72Z", "fill": ["#5bb6e8", "#1f6fb2"] },
    { "type": "shape", "shape": "sun", "x": 90, "y": 160, "w": 110, "h": 110, "fill": "#ffc53d", "loop": "pulse", "ms": 3000 },
    { "type": "arrow", "x1": 300, "y1": 580, "x2": 300, "y2": 340, "color": "#e8590c", "strokeWidth": 7, "dash": "dash", "step": 1, "in": "wipe", "from": "bottom" },
    { "type": "text", "text": "1 Evaporation", "x": 330, "y": 440, "w": 240, "size": 28, "bold": true, "step": 1, "delay": 300, "in": "fade" },
    { "type": "shape", "shape": "cloud", "x": 420, "y": 170, "w": 230, "h": 130, "fill": "#dfe7ee", "stroke": "#9fb0c0", "strokeWidth": 2, "step": 2, "in": "zoomIn", "move": [360, 0], "ease": "easeInOut" },
    { "type": "text", "text": "2 Condensation", "x": 420, "y": 310, "w": 260, "size": 28, "bold": true, "step": 2, "in": "fade" },
    { "type": "icon", "icon": "droplets", "x": 880, "y": 310, "size": 60, "color": "#1f6fb2", "step": 3, "in": "dropIn", "delay": 200 },
    { "type": "text", "text": "3 Rain", "x": 1080, "y": 220, "w": 128, "size": 28, "bold": true, "step": 3, "in": "fade" },
    { "type": "arrow", "x1": 1010, "y1": 480, "x2": 790, "y2": 610, "color": "#ffffff", "strokeWidth": 7, "bend": 30, "step": 4, "in": "wipe", "from": "right" },
    { "type": "text", "text": "4 Back to the sea", "x": 540, "y": 510, "w": 260, "size": 28, "bold": true, "step": 4, "delay": 300, "in": "fade" }
  ],
  "notes": "Four clicks, one for each stage. Start with the question: where was this water a week ago?" }
```

### Movement on a map

Both corps are there from the start and march on the clicks.

```json
{ "layout": "free", "title": "Two corps close the ring in three moves", "background": "#efe6d2", "source": "An invented example",
  "elements": [
    { "type": "path", "d": "M72 440C260 380 380 490 560 440S900 350 1208 410", "stroke": "#6fa3c7", "strokeWidth": 16, "fill": "none" },
    { "type": "shape", "shape": "rect", "x": 600, "y": 280, "w": 90, "h": 60, "fill": "#a33b3b", "name": "fort", "shadow": true },
    { "type": "text", "text": "Fortress", "x": 575, "y": 232, "w": 140, "size": 26, "bold": true, "align": "center" },
    { "name": "north", "then": [{ "step": 1, "move": "M0 0C70 -40 130 0 170 60", "ms": 1800 }, { "step": 3, "move": [60, 24], "ms": 900 }],
      "elements": [
        { "type": "shape", "shape": "rect", "x": 250, "y": 190, "w": 70, "h": 44, "fill": "#2f5d8a" },
        { "type": "text", "text": "I", "x": 250, "y": 192, "w": 70, "size": 28, "bold": true, "align": "center", "color": "#ffffff" }
      ] },
    { "name": "south", "then": [{ "step": 2, "move": "M0 0C-30 -90 -80 -170 -150 -210", "ms": 1800 }, { "step": 3, "move": [-70, -20], "ms": 900 }],
      "elements": [
        { "type": "shape", "shape": "rect", "x": 960, "y": 540, "w": 70, "h": 44, "fill": "#2f5d8a" },
        { "type": "text", "text": "II", "x": 960, "y": 542, "w": 70, "size": 28, "bold": true, "align": "center", "color": "#ffffff" }
      ] },
    { "type": "shape", "shape": "ellipse", "x": 450, "y": 170, "w": 390, "h": 280, "fill": "none", "stroke": "#a33b3b", "strokeWidth": 5, "dash": "dash", "step": 3, "delay": 900, "in": "zoomIn" },
    { "type": "text", "text": "No way out by nightfall", "x": 860, "y": 170, "w": 348, "size": 30, "bold": true, "color": "#a33b3b", "step": 3, "delay": 1200, "in": "fade" }
  ],
  "notes": "First click: the first corps comes from the north-west. Second click: the second corps crosses the river from the south. Third click: both close up and the ring is shut." }
```

### Press a part to learn more

```json
{ "layout": "free", "title": "Press a part of the plant",
  "elements": [
    { "type": "path", "d": "M330 640C322 520 338 420 330 300", "stroke": "#2f9e44", "strokeWidth": 14, "fill": "none" },
    { "type": "shape", "shape": "star", "adjust": { "points": 10, "inner": 0.55 }, "name": "flower", "x": 250, "y": 180, "w": 160, "h": 160, "fill": "#f06595", "loop": "swing" },
    { "type": "shape", "shape": "teardrop", "name": "leaf", "x": 345, "y": 440, "w": 130, "h": 90, "fill": "#51cf66" },
    { "type": "path", "d": "M330 640C300 665 270 670 240 676M330 640C332 662 330 670 328 682M330 640C362 665 390 668 420 676", "name": "roots", "stroke": "#8b5e3c", "strokeWidth": 9, "fill": "none" },
    { "type": "text", "text": "**Flower**\nCalls insects with colour and scent", "x": 620, "y": 190, "w": 560, "size": 30, "on": "flower", "in": "floatIn" },
    { "type": "text", "text": "**Leaf**\nMakes sugar from light, water and air", "x": 620, "y": 360, "w": 560, "size": 30, "on": "leaf", "in": "floatIn" },
    { "type": "text", "text": "**Roots**\nHold the plant and drink for it", "x": 620, "y": 530, "w": 560, "size": 30, "on": "roots", "in": "floatIn" }
  ],
  "notes": "Click the flower, the leaf or the roots, in the order the class calls them out." }
```

### One drawing that grows over two slides

Slide one shows the whole, slide two the detail. The same `key` lets the cell glide and grow.

```json
[
  { "layout": "free", "title": "A leaf is made of cells",
    "elements": [
      { "type": "path", "d": "M120 560C200 260 520 180 820 220C780 520 460 660 120 560Z", "fill": ["#8ce99a", "#2b8a3e"], "key": "leaf" },
      { "type": "shape", "shape": "roundRect", "x": 480, "y": 380, "w": 60, "h": 44, "fill": "#d3f9d8", "stroke": "#2b8a3e", "strokeWidth": 3, "key": "cell" },
      { "type": "text", "text": "About 0.05 mm across", "x": 860, "y": 380, "w": 340, "size": 28 }
    ], "notes": "Point at the small box. Say that the next slide goes inside it." },
  { "layout": "free", "title": "Inside, green grains catch the light",
    "elements": [
      { "type": "shape", "shape": "roundRect", "x": 120, "y": 180, "w": 660, "h": 460, "fill": "#d3f9d8", "stroke": "#2b8a3e", "strokeWidth": 10, "radius": 60, "key": "cell" },
      { "type": "shape", "shape": "ellipse", "x": 220, "y": 260, "w": 130, "h": 80, "fill": "#37b24d", "in": "zoomIn", "delay": 700, "loop": "float" },
      { "type": "shape", "shape": "ellipse", "x": 500, "y": 300, "w": 130, "h": 80, "fill": "#37b24d", "in": "zoomIn", "delay": 850, "loop": "float" },
      { "type": "shape", "shape": "ellipse", "x": 330, "y": 480, "w": 130, "h": 80, "fill": "#37b24d", "in": "zoomIn", "delay": 1000, "loop": "float" },
      { "type": "arrow", "x1": 850, "y1": 330, "x2": 640, "y2": 340, "color": "text", "strokeWidth": 4, "step": 1, "in": "wipe", "from": "right" },
      { "type": "text", "text": "**Chloroplast**\nTurns light into sugar", "x": 870, "y": 290, "w": 340, "size": 28, "step": 1, "in": "fade" }
    ], "notes": "Wait until the cell has filled the slide, then click for the name." }
]
```

### A title over a photo

```json
{ "layout": "free", "background": "#050816",
  "elements": [
    { "type": "picture", "search": "city skyline night", "describe": "A city at night", "x": 0, "y": 0, "w": 1280, "h": 720 },
    { "type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 1280, "h": 720, "fill": ["#05081600", "#050816e6"], "angle": 90 },
    { "type": "text", "text": "AWAKE", "x": 90, "y": 380, "w": 1100, "size": 150, "bold": true, "font": "heading", "color": "#ffffff", "effects": { "neon": { "color": "#5bd8f0" } }, "in": "rise", "by": "letter", "stagger": 70, "ease": "backOut" },
    { "type": "text", "text": "What a city does while we sleep", "x": 96, "y": 600, "w": 1000, "size": 34, "color": "#ffffff", "in": "fade", "delay": 900 }
  ],
  "notes": "Stay silent until the letters have come." }
```

### Exact movement with keyframes

```json
{ "layout": "free", "title": "A pendulum keeps its time",
  "elements": [
    { "type": "shape", "shape": "rect", "x": 300, "y": 160, "w": 320, "h": 14, "fill": "text2" },
    { "name": "pendulum", "keys": { "rotate": [[0, 24], [0.5, -24, "sineInOut"], [1, 24, "sineInOut"]] }, "keysMs": 2400, "repeat": "loop",
      "elements": [
        { "type": "line", "x1": 460, "y1": 174, "x2": 460, "y2": 500, "color": "text", "strokeWidth": 5 },
        { "type": "shape", "shape": "ellipse", "x": 415, "y": 480, "w": 90, "h": 90, "fill": ["accent1", "accent2"], "shadow": true },
        { "type": "shape", "shape": "rect", "x": 415, "y": -222, "w": 90, "h": 396, "fill": "none" }
      ] },
    { "type": "text", "text": "Twice the weight?\nThe same time.", "x": 780, "y": 220, "w": 420, "size": 32, "step": 1, "in": "fade" },
    { "type": "text", "text": "Four times the length?\nTwice the time.", "x": 780, "y": 400, "w": 420, "size": 32, "step": 2, "in": "fade" }
  ],
  "notes": "Things turn around the middle of their box. The unseen rectangle makes the group reach as far above the beam as below, so it swings from the beam." }
```

### A menu that leads to hidden details

```json
[
  { "layout": "free", "title": "Which question first?",
    "elements": [
      { "type": "shape", "shape": "roundRect", "radius": 24, "x": 72, "y": 220, "w": 540, "h": 360, "fill": "accent1", "text": "What does it cost?", "size": 38, "bold": true, "link": 2, "shadow": true },
      { "type": "shape", "shape": "roundRect", "radius": 24, "x": 668, "y": 220, "w": 540, "h": 360, "fill": "accent3", "text": "When is it ready?", "size": 38, "bold": true, "link": "next", "shadow": true }
    ], "notes": "Let the audience choose. The left box opens the hidden slide about the cost." },
  { "layout": "numbers", "hidden": true, "title": "What it costs", "items": [{ "value": "฿12,000", "title": "once", "text": "Material and tools" }, { "value": "฿800", "title": "a month", "text": "Power and care" }],
    "elements": [{ "type": "text", "text": "Back", "x": 1090, "y": 630, "w": 120, "size": 24, "align": "center", "fill": "bg2", "radius": 12, "link": "prev" }], "notes": "Press Back to return to the choice." }
]
```
