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

{{ENTRANCES}}

### Ways to stress, for `emphasis` (once) and `loop` (again and again)

{{EMPHASES}}

### Ways to go, for `out`

{{EXITS}}

## Text in parts

`"by": "letter"`, `"word"` or `"paragraph"` lets the parts of a text come one after another with any effect. `"stagger"` is the time between two of them in ms, `"order"` is `forward`, `backward`, `center` or `random`.

## Easings

For `ease` and for keyframes: {{EASINGS}}, `spring`, or the four numbers of a Bézier curve such as `[0.2, 0.8, 0.2, 1]`.

`backOut` overshoots a little and `bounceOut` lands like a ball. `linear` suits what turns or flows without end.

## Motion paths

For `move`, about 300 px across: {{PATHS}}.

## Changes between slides

For `transition`: {{TRANSITIONS}}. With settings: `{ "type": "push", "direction": "up", "ms": 900 }`. Directions are `left`, `right`, `up`, `down`, and `in` or `out` for `zoom` and `iris`.

## Shapes

For `shape`, also as the mask of a picture. Settings go into `"adjust"`, for example `{ "shape": "star", "adjust": { "points": 8, "inner": 0.6 } }`. The value after a name is the usual one, the brackets hold what is possible.

{{SHAPES}}

## Fonts

For `fonts` of a style and `font` of a text. Those with Thai letters: {{THAI_FONTS}}.

Without Thai letters (Thai words get a fitting one): {{OTHER_FONTS}}.

## Colours of the styles

Name a colour instead of writing it out, and it stays right when the user picks another style. This list tells what the names stand for, so you can judge what is readable on what. Words in a shape find a readable colour by themselves unless you give `textColor`.

{{STYLE_COLORS}}
