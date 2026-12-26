# What Koo Mean Slide can do, and where it ends

- [For the person who presents](#for-the-person-who-presents)
- [In the editor](#in-the-editor)
- [What an AI can put into the text file](#what-an-ai-can-put-into-the-text-file)
- [Files in and out](#files-in-and-out)
- [Sharing](#sharing)
- [Limits](#limits)
- [Files saved by the app](#files-saved-by-the-app)

The app is free of cost and needs no account. It runs in any current browser on computers, tablets and phones, in Thai and English. Slides are stored in the browser of the device they were made on, and work without a connection. They are uploaded only when the user shares a link. The app can be installed from the browser's menu.

## For the person who presents

- Present full screen. Click, tap, swipe, arrow keys, space or a remote control lead on. A slide number followed by Enter jumps there. G shows all slides, B and W a black or white screen, F full screen.
- Presenter view: notes, clock, timer with a planned length, the slide now, and what comes after the next click, while the other screen shows only the slides. Chrome and Edge can place the two windows by themselves. In other browsers the user drags the slide window to the second screen.
- Laser pointer (L), pen (P) and highlighter (H), E clears the drawing.
- Slides may go on by themselves and start again at the end, for a screen in a hall.
- Safari on iPhone does not let web pages fill the whole screen. Adding the app to the Home Screen gives the slides more room.

## In the editor

Everything you write can be changed there by hand afterwards.

- {{SHAPE_COUNT}} shapes with handles for their settings, lines, curves and connectors, freehand drawing, a pen for Bézier curves, and combining shapes and pictures by union, subtract, intersect and fragment.
- Text with {{FONT_COUNT}} fonts, {{THAI_COUNT}} of them with Thai letters, or fonts the user adds as files. Outline, shadow, neon, glass, echo, 3D, glitch, text on an arc or wave, and letters that stretch freely.
- Pictures: crop, mask with any shape, brightness, contrast, colour, blur, sepia.
- Shadows, frosted glass, blend modes, gradients, transparency, groups, alignment and snapping, a theme with ten colours and two fonts that recolours the whole deck.
- {{EFFECT_COUNT}} effects, {{PATH_COUNT}} ready-made motion paths and paths drawn by hand, keyframes on a timeline, recording of movement by hand, effects that start on a click, with or after others, or on a click on a certain thing, loops, letter by letter, {{TRANSITION_COUNT}} changes between slides, morph included.
- Templates for school and life, and slide layouts. Users can save their own.
- Undo, and up to 20 earlier versions of every deck.
- Slide sizes: 16:9, 4:3, square, phone portrait, A4 and any other. Decks from an AI start at 16:9, and "Slide size" in the File menu changes that.

## What an AI can put into the text file

19 layouts, 10 styles or own colours and fonts, charts, tables, diagrams, a quiz, every Lucide icon, photos from Wikimedia Commons by search words, drawings as SVG, picture files as data, and scenes of placed elements with everything the part about scenes describes.

What only the editor can do: combining shapes, cropping a picture by hand, recorded movement, fonts from files, 4:3 and other sizes. Say so if the user asks for it, and make the rest.

## Files in and out

- Opens: `.kslide`, `.pptx` (text, shapes, pictures, tables, common charts and most animations stay editable), and `.pdf` (as editable parts or as pictures). Pictures for a slide may be PNG, JPG, WebP, GIF, SVG or AVIF.
- Saves: PDF with searchable text, PNG and JPG for each slide, and `.kslide` with everything in it. Pictures and PDF show every slide as it is at the end of its show, so put nothing important on something that disappears.
- It cannot save .pptx or video.
- Files from PowerPoint and PDF come in as close as possible, not identically. Rare charts and old picture formats become a placeholder.

## Sharing

"Share" makes a link that anyone can watch in a browser without an account. The owner decides whether viewers may take a copy. Making links needs a Google sign-in, and only people whom the owner of the site has let in can do it. Everybody else can send the `.kslide` file.

## Limits

| What | At most |
|---|---|
| Slides in a deck | {{SLIDES}} |
| Things on a slide | {{ELEMENTS}}, of those an AI places: 400 |
| Animations on a slide | {{ANIMATIONS}} |
| Characters in one text of the text file | 20,000 |
| Characters in the notes of a slide | {{NOTES}} |
| Values in a chart, lines or groups in a chart | 60, 24 |
| Rows and columns of a table | 200, 40, divided over several slides |
| One picture file | 50 MB, made smaller above 4096 pixels a side |
| The text file with all its pictures | about 48 million characters |
| A deck behind a shared link | 50 MB |

What does not fit on a slide in readable letters is divided over several slides by itself. Better than that is to write less.

Photos come from Wikimedia Commons when the user opens the file, so that needs a connection, and the library allows only so many requests in a minute. The app adds a last slide that names who made the photos, because their licences ask for it.

## Files saved by the app

A `.kslide` file that starts with `{` is the text form this skill describes. Change it and give it back.

One that starts with `PK` was saved in the app. It is a ZIP file:

- `mimetype`, `manifest.json` and `deck.json`, the whole deck with the exact place of everything
- `assets/<sha-256 of the file>.<type>`, the pictures and fonts

To change words in it, open `deck.json` with code. `slides[].elements[]` are the things on a slide, groups have `children`, and words are in `text.paragraphs[].runs[].text`. `slides[].notes` holds the notes. Change only these values, keep every id, leave the files in `assets` alone, and write a new ZIP with the same names in it. For anything larger, such as new slides, read the words and make a new deck in the text form, and tell the user that its design will be a new one.
