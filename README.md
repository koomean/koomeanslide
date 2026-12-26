# Koo Mean Slide

A slide maker that runs in the browser: as easy to start with as Canva, with the drawing and animation tools of a desktop program. It works on computers, tablets and phones, in English and Thai.

**[slide.koomean.com](https://slide.koomean.com)**

![The editor, with an animated map of the battle of Austerlitz and its timeline](docs/editor.jpg)

## What it does

**Make slides.** Shapes, straight and curved lines, pictures, freehand drawing and a pen for Bézier curves. Combine shapes and pictures by union, subtract, intersect and fragment. Text can bend along a curve and take an outline, shadow, glow, neon, glass or 3D look. Start from a built-in template, or save your own slides as one.

**Let any AI write them.** Press *Make with AI*, say what the slides are about, choose whether they get photos, drawings, both or neither, and copy the message into ChatGPT, Claude, Gemini or any other assistant. It answers with a `.kslide` file, or with text to paste. The app turns that into finished slides with layouts, charts, pictures and motion, ready to present or to edit. It finds the photos itself, names their makers on a last slide, and lets you swap any of them.

**Teach your AI this app.** Assistants that take skills or documents can learn all of it once, from the skill on the same page. After that you only type a topic.

**Animate them.** 77 effects and 17 slide changes, including morph. Effects can overlap, wait for each other, start on a click or on a click on a certain element, and loop until the next click or until the slide ends. Draw your own motion paths, set keyframes on a timeline, or press Record and move things by hand. The *Austerlitz 1805* template shows what is possible.

**Present.** Click, tap, swipe, use the arrow keys or a remote control. Presenter view gives you your notes, a clock, and the previous and next slide, while the other screen shows only the slides. Point with a laser, pen or highlighter.

**Bring files in and out.** Open `.pptx` and `.pdf` files and keep editing their text, shapes and pictures. Export to PDF, JPG or PNG, or save a `.kslide` file with everything in it: slides, animations, pictures and fonts.

**Share a link.** Anyone with the link can watch in a browser, without an account.

Decks are stored in your browser and work offline. Nothing is uploaded until you share. The one thing that leaves your computer before that is a few search words, when slides from an AI ask for photos: they go to [Wikimedia Commons](https://commons.wikimedia.org), which the photos come from.

## Good to know

- Files from PowerPoint and PDF come in as close as possible, not identically. Tables and common charts are redrawn as shapes you can edit. Rare charts and some old picture formats become a placeholder. The app tells you what it had to simplify.
- Check what an AI wrote before you show it, facts and photos alike. Photos are found by a few words, so one may not show quite what the slide means.
- Presenter view can place its windows on the right screens by itself in Chrome and Edge. In other browsers, drag the slide window to the second screen.
- Safari on iPhone does not let web pages fill the whole screen. Adding the app to the Home Screen gives slides more room.
- Creating links needs a sign-in, which is limited to people the owner has let in. To let others share on your own copy, host it yourself as described below.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.19 or later.

```bash
npm install
npm run dev
```

This runs the whole app on http://localhost:5178, except for sharing. To try sharing too, copy `.dev.vars.example` to `.dev.vars`, prepare a local database once, and start the local server for it:

```bash
npx wrangler d1 migrations apply koomean-slide --local
npm run dev:cf
```

Leave it running, start `npm run dev` in a second terminal, and use http://localhost:5178 again. The Share dialog there has a sign-in for development that needs no Google account.

Other commands: `npm test`, `npm run typecheck`, `npm run build`.

## Host your own

The app is a set of static files plus one small [Cloudflare Worker](https://developers.cloudflare.com/workers/) for shared links.

1. Create a D1 database and an R2 bucket, and put their names and id in `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create koomean-slide
   npx wrangler r2 bucket create koomean-slide-decks
   ```
2. In `wrangler.jsonc`, set your own domain under `routes` and `PUBLIC_ORIGIN`, and your own Google sign-in client under `GOOGLE_CLIENT_ID`. Allow your address in that client's settings.
3. The `PORTAL` service decides who may create links. Under `services`, name a Worker of your own that answers the question in [worker/portal.ts](worker/portal.ts). Or delete the `services` block: then nobody can create links, and everything else works.
4. Publish:
   ```bash
   npx wrangler d1 migrations apply koomean-slide --remote
   npm run deploy
   ```

## How it is built

TypeScript, React, Vite and Cloudflare Workers. Every slide is drawn as SVG, and every animation is a pure function of time, so scrubbing, exporting and presenting all show the same picture. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the parts and how they fit together.

### The text form of a .kslide file

A `.kslide` file normally holds a whole deck with its pictures and fonts. It can also be plain JSON text with only the content of the slides, and the app does the design:

```json
{
  "format": "kslide-ai", "version": 1, "title": "Why bees matter", "style": "forest",
  "slides": [
    { "layout": "cover", "title": "Why bees matter", "subtitle": "Small insects behind a third of our food" },
    { "layout": "steps", "title": "How a flower becomes a fruit", "items": [{ "title": "Visit", "text": "A bee looks for nectar" }, { "title": "Carry", "text": "Pollen sticks to it" }] }
  ]
}
```

[src/ai/guide.md](src/ai/guide.md) describes the most useful part of it, and is also what assistants get to read when you copy the message. [skills/koo-mean-slide](skills/koo-mean-slide) goes further, with scenes, clicks, keyframes and the name of every effect and shape, and has a script that checks a file. The build packs it as `koo-mean-slide-skill.zip` and as the single file `koo-mean-slide-skill.md`.

## License

[MIT](LICENSE). The fonts come from [Fontsource](https://fontsource.org) and keep their own open licenses. The build collects the licenses of all packages it contains in `licenses.txt`.
