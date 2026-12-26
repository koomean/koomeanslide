# Names the app knows

- [Effects](#effects)
- [Settings of text that comes in parts](#text-in-parts)
- [Easings](#easings)
- [Motion paths](#motion-paths)
- [Changes between slides](#changes-between-slides)
- [Shapes](#shapes)
- [Fonts](#fonts)
- [Colours of the styles](#colours-of-the-styles)

## Effects

Settings go into `"options"`, for example `"in": "zoomIn", "options": { "from": 0.2 }`. The value after a name is the usual one. `direction` can also be written as `"from": "left"`.

### Ways to appear, for `in`

- `appear`: Appear
- `fade`: Fade in
- `flyIn`: Fly in. `direction` left (left, right, up, down, upLeft, upRight, downLeft, downRight)
- `floatIn`: Float in. `direction` down (left, right, up, down); `distance` 60 (10 to 400 px)
- `zoomIn`: Zoom in. `from` 0.4 (0 to 4)
- `growTurn`: Grow and turn. `degrees` 90 (-360 to 360)
- `spinIn`: Spin in. `turns` 1 (0.25 to 6); `direction` clockwise (clockwise, counterclockwise)
- `wipe`: Wipe. `direction` left (left, right, up, down)
- `split`: Split. `direction` verticalOut (verticalOut, verticalIn, horizontalOut, horizontalIn)
- `iris`: Iris. `shape` circle (circle, box, diamond); `direction` out (out, in)
- `clock`: Clock. `direction` clockwise (clockwise, counterclockwise); `spokes` 1 (1 to 8)
- `blinds`: Blinds. `axis` horizontal (horizontal, vertical); `count` 8 (2 to 30)
- `checker`: Checkerboard. `direction` left (left, right, up, down)
- `strips`: Strips. `direction` upLeft (upLeft, upRight, downLeft, downRight)
- `bounceIn`: Bounce in
- `swivel`: Swivel. `axis` vertical (vertical, horizontal); `turns` 1 (0.5 to 6)
- `flipIn`: Flip open. `direction` up (left, right, up, down)
- `dropIn`: Drop in
- `stretch`: Stretch. `direction` center (center, left, right, up, down)
- `rise`: Rise. `direction` down (down, up)
- `typewriter`: Typewriter
- `blurIn`: Blur in. `amount` 20 (2 to 80 px)
- `draw`: Draw
- `peekIn`: Peek in. `direction` down (left, right, up, down)
- `whip`: Whip in. `direction` left (left, right)
- `expand`: Expand
- `dissolve`: Dissolve

### Ways to stress, for `emphasis` (once) and `loop` (again and again)

- `pulse`: Pulse. `amount` 1.12 (0.5 to 2)
- `grow`: Grow or shrink. `amount` 1.5 (0.1 to 5); `axis` both (both, horizontal, vertical)
- `spin`: Spin. `degrees` 360 (-3600 to 3600)
- `teeter`: Teeter. `degrees` 6 (1 to 45)
- `shake`: Shake. `amount` 14 (2 to 80 px); `axis` horizontal (horizontal, vertical)
- `bounce`: Bounce. `distance` 60 (5 to 400 px)
- `wave`: Wave. `distance` 18 (2 to 120 px)
- `blink`: Blink
- `transparency`: Transparency. `amount` 0.5 (0 to 1)
- `colorFill`: Fill color. `color` accent3
- `colorText`: Text color. `color` accent3
- `colorStroke`: Line color. `color` accent3
- `brighten`: Brighten. `amount` 1.35 (0.2 to 3)
- `desaturate`: Desaturate. `amount` 1 (0 to 1)
- `blurPulse`: Blur pulse. `amount` 10 (1 to 60 px)
- `heartbeat`: Heartbeat. `amount` 1.2 (1.02 to 2)
- `jelly`: Jelly. `amount` 0.22 (0.02 to 0.6)
- `float`: Float. `distance` 12 (2 to 120 px)
- `swing`: Swing. `degrees` 14 (1 to 60)
- `flash`: Flash. `amount` 2.2 (1.1 to 4)
- `tada`: Tada. `amount` 1.12 (1.02 to 1.6)
- `tracking`: Letter spacing. `amount` 0.2 (-0.2 to 1)
- `turn`: Turn over. `axis` vertical (vertical, horizontal); `turns` 1 (1 to 6)

### Ways to go, for `out`

- `disappear`: Disappear
- `fadeOut`: Fade out
- `flyOut`: Fly out. `direction` left (left, right, up, down, upLeft, upRight, downLeft, downRight)
- `floatOut`: Float out. `direction` down (left, right, up, down); `distance` 60 (10 to 400 px)
- `zoomOut`: Zoom out. `from` 0.4 (0 to 4)
- `shrinkTurn`: Shrink and turn. `degrees` 90 (-360 to 360)
- `spinOut`: Spin out. `turns` 1 (0.25 to 6); `direction` clockwise (clockwise, counterclockwise)
- `wipeOut`: Wipe out. `direction` left (left, right, up, down)
- `splitOut`: Split out. `direction` verticalOut (verticalOut, verticalIn, horizontalOut, horizontalIn)
- `irisOut`: Iris out. `shape` circle (circle, box, diamond); `direction` out (out, in)
- `clockOut`: Clock out. `direction` clockwise (clockwise, counterclockwise); `spokes` 1 (1 to 8)
- `blindsOut`: Blinds out. `axis` horizontal (horizontal, vertical); `count` 8 (2 to 30)
- `checkerOut`: Checkerboard out. `direction` left (left, right, up, down)
- `stripsOut`: Strips out. `direction` upLeft (upLeft, upRight, downLeft, downRight)
- `bounceOut`: Bounce out
- `swivelOut`: Swivel out. `axis` vertical (vertical, horizontal); `turns` 1 (0.5 to 6)
- `flipOut`: Flip shut. `direction` up (left, right, up, down)
- `dropOut`: Drop out
- `compress`: Squeeze. `direction` center (center, left, right, up, down)
- `sink`: Sink. `direction` down (down, up)
- `erase`: Erase
- `blurOut`: Blur out. `amount` 20 (2 to 80 px)
- `undraw`: Undraw
- `peekOut`: Peek out. `direction` down (left, right, up, down)
- `whipOut`: Whip out. `direction` left (left, right)
- `collapse`: Collapse
- `dissolveOut`: Dissolve out

## Text in parts

`"by": "letter"`, `"word"` or `"paragraph"` lets the parts of a text come one after another with any effect. `"stagger"` is the time between two of them in ms, `"order"` is `forward`, `backward`, `center` or `random`.

## Easings

For `ease` and for keyframes: `linear`, `ease`, `easeIn`, `easeOut`, `easeInOut`, `quadIn`, `quadOut`, `quadInOut`, `cubicIn`, `cubicOut`, `cubicInOut`, `expoIn`, `expoOut`, `expoInOut`, `sineIn`, `sineOut`, `sineInOut`, `backIn`, `backOut`, `backInOut`, `elasticIn`, `elasticOut`, `elasticInOut`, `bounceIn`, `bounceOut`, `bounceInOut`, `spring`, or the four numbers of a Bézier curve such as `[0.2, 0.8, 0.2, 1]`.

`backOut` overshoots a little and `bounceOut` lands like a ball. `linear` suits what turns or flows without end.

## Motion paths

For `move`, about 300 px across: `lineRight`, `lineLeft`, `lineUp`, `lineDown`, `lineDiagonal`, `arcUp`, `arcDown`, `turnDown`, `turnUp`, `sCurve`, `uTurn`, `circle`, `oval`, `square`, `diamond`, `triangle`, `hexagon`, `star`, `figureEight`, `zigzag`, `wave`, `hops`, `spiral`, `heart`, `loop`.

## Changes between slides

For `transition`: `none`, `fade`, `dissolve`, `push`, `cover`, `uncover`, `wipe`, `split`, `iris`, `clock`, `blinds`, `zoom`, `flip`, `cube`, `swing`, `blur`, `fadeBlack`, `morph`. With settings: `{ "type": "push", "direction": "up", "ms": 900 }`. Directions are `left`, `right`, `up`, `down`, and `in` or `out` for `zoom` and `iris`.

## Shapes

For `shape`, also as the mask of a picture. Settings go into `"adjust"`, for example `{ "shape": "star", "adjust": { "points": 8, "inner": 0.6 } }`. The value after a name is the usual one, the brackets hold what is possible.

- Basic: `rect`, `roundRect` (`r` 0.16, 0 to 0.5), `ellipse`, `triangle` (`apex` 0.5, 0 to 1), `rightTriangle`, `diamond`, `parallelogram` (`slant` 0.25, 0 to 0.9), `trapezoid` (`inset` 0.22, 0 to 0.5), `plus` (`thickness` 0.36, 0.05 to 0.95), `donut` (`hole` 0.55, 0.05 to 0.95), `frame` (`thickness` 0.12, 0.01 to 0.48), `halfCircle`, `pie` (`start` 0, 0 to 360; `end` 270, 0 to 360), `chord` (`start` 45, 0 to 360; `end` 270, 0 to 360), `arcBand` (`start` 180, 0 to 360; `end` 0, 0 to 360; `thickness` 0.22, 0.01 to 0.5), `lShape` (`x` 0.4, 0.02 to 1; `y` 0.4, 0.02 to 1), `diagStripe` (`x` 0.5, 0 to 0.98), `snipRect` (`s` 0.18, 0 to 0.5), `roundTop` (`r` 0.3, 0 to 0.5), `teardrop`, `cube` (`depth` 0.25, 0 to 0.9), `can` (`depth` 0.25, 0.02 to 0.9)
- Polygon: `polygon` (`sides` 6, 3 to 24)
- Stars: `star` (`points` 5, 3 to 40; `inner` 0.42, 0.05 to 0.95), `burst` (`points` 14, 5 to 40; `inner` 0.62, 0.05 to 0.95)
- Arrows: `arrowRight` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowLeft` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowUp` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowDown` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowLeftRight` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowUpDown` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowQuad` (`head` 0.24, 0.05 to 0.48; `shaft` 0.2, 0.05 to 0.9), `arrowNotched` (`head` 0.5, 0.05 to 1; `shaft` 0.5, 0.05 to 1), `arrowBent` (`head` 0.34, 0.05 to 0.5; `shaft` 0.24, 0.05 to 0.5), `arrowUTurn` (`head` 0.34, 0.05 to 0.5; `shaft` 0.22, 0.05 to 0.4), `arrowCurved` (`head` 0.42, 0.05 to 0.7; `shaft` 0.26, 0.05 to 0.6), `chevron` (`point` 0.4, 0.05 to 1), `pentagonArrow` (`point` 0.4, 0.05 to 1)
- Speech bubbles: `bubbleRect` (`tipX` 0.2, -1 to 2; `tipY` 1.25, -1 to 2), `bubbleRound` (`tipX` 0.2, -1 to 2; `tipY` 1.25, -1 to 2; `r` 0.18, 0 to 0.5), `bubbleEllipse` (`tipX` 0.2, -1 to 2; `tipY` 1.25, -1 to 2), `bubbleCloud` (`tipX` 0.2, -1 to 2; `tipY` 1.25, -1 to 2)
- Flow charts: `flowTerminator`, `flowDocument`, `flowManualInput`, `flowPredefined`, `flowDelay`, `flowDisplay`
- Symbols: `heart`, `cloud`, `lightning`, `moon` (`phase` 0.35, 0.05 to 0.95), `sun` (`rays` 10, 4 to 32), `gear` (`teeth` 9, 5 to 32), `drop`, `ribbon`, `wave` (`depth` 0.12, 0 to 0.2), `flag`, `check`, `cross` (`thickness` 0.24, 0.04 to 0.9), `smile`, `bracketLeft`, `bracketRight`, `braceLeft`, `braceRight`

## Fonts

For `fonts` of a style and `font` of a text. Those with Thai letters: IBM Plex Sans Thai, Sarabun, Kanit, Prompt, Noto Sans Thai, Anuphan, Mitr, Chakra Petch, Trirong, Charm, Itim, Sriracha.

Without Thai letters (Thai words get a fitting one): Inter, Montserrat, Playfair Display, Lora, Oswald, Anton, Bebas Neue, Space Mono, Pacifico, Permanent Marker.

## Colours of the styles

Name a colour instead of writing it out, and it stays right when the user picks another style. This list tells what the names stand for, so you can judge what is readable on what. Words in a shape find a readable colour by themselves unless you give `textColor`.

| style | bg | bg2 | text | text2 | accent1 | accent2 | accent3 | accent4 | accent5 | accent6 |
|---|---|---|---|---|---|---|---|---|---|---|
| `clean` | #ffffff | #edf2fb | #14213d | #53627c | #245beb | #f2a900 | #12a5c4 | #d0453c | #1a8f6a | #7a4fd6 |
| `lagoon` | #f4fbfb | #dcf0f0 | #0c3540 | #47707a | #0b7f8c | #ff8a5c | #3fb8a5 | #f4b740 | #2c5f9e | #8a6fc9 |
| `forest` | #f6faf2 | #e3efd9 | #1d3a2a | #51705c | #2f7d4a | #e0a030 | #86b84c | #c8553d | #3b7ea1 | #8c6bb1 |
| `sunset` | #fffaf7 | #fdebe2 | #3b1c4a | #7b5a80 | #d9486e | #f58a42 | #7a3e9d | #f7b733 | #2f8f9d | #4c5fd5 |
| `midnight` | #0c1530 | #1a2750 | #eef3ff | #a9b8dc | #5ad7f0 | #9b8cff | #ff7fa8 | #ffc861 | #5fe0a8 | #6f9bff |
| `chalk` | #1f4b43 | #295d53 | #f6fbf4 | #b4d3c8 | #ffd55e | #ff9c86 | #8fd3f4 | #c5e89a | #e3c3f7 | #ffffff |
| `playful` | #f3f7ff | #e1e9ff | #2a2357 | #5e5a8c | #5b4bdb | #ff5d73 | #ffb400 | #12b886 | #1c9cf0 | #ff7ac6 |
| `classic` | #ffffff | #f1f1f4 | #1b1a1f | #5d5b66 | #9b1c31 | #b98a2f | #2f4858 | #6b7f59 | #7d5a86 | #c06b3e |
| `bold` | #ffffff | #f2f3f5 | #111318 | #4b4f5a | #ffd21f | #ff4b3e | #1f6feb | #17a673 | #8e44ec | #ff8f1f |
| `blossom` | #fff7fa | #fde4ee | #4a2140 | #85607a | #c93b7c | #f2a03d | #8f6bd1 | #3fa796 | #e86a92 | #5a86d6 |
