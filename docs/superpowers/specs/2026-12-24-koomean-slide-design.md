# Koo Mean Slide: design

Hosted at `slide.koomean.com`, code in the public GitHub repository `koomean/koomeanslide`.

## Intent

A slide editor for the owner and friends. It should feel as easy as Canva and go as deep as PowerPoint, on computers, tablets and phones. It is a personal tool, not a commercial product, so there are no plans, upsells, teams or analytics.

## Goals

1. Draw and style shapes, lines, images and text, including curved text and text effects.
2. Cut and merge shapes and images (union, subtract, intersect, fragment) and edit Bezier paths.
3. Animate every element on a real timeline: overlapping effects, triggers, keyframes, motion paths, loops.
4. Present with a console on the computer and only the slide on the big screen.
5. Open `.pptx` and `.pdf` files and keep editing their contents.
6. Save everything in one file that can be reopened, and reuse decks as templates.
7. Share a deck as a link that friends open without an account.

## Non-goals

- Live co-editing, comments from several people, cloud sync of drafts.
- Exporting `.pptx`.
- Charts, SmartArt and 3D models as live objects. They import as pictures or simple shapes where possible.

A failure even if it works: chrome so busy that a friend cannot make a slide in the first minute, or Thai text that breaks when styled or animated.

## Constraints

- Thai and English everywhere. Thai vowels and tone marks stay attached to their consonant, so text is handled per grapheme cluster.
- Cloudflare free allowances are shared with the owner's other sites, so shared storage is capped.
- The repository is public, so it must contain no private addresses, keys or user data.
- Existing koomean.com services must not change.

## Approaches considered

| | How it works | Trade-off |
|---|---|---|
| **DOM + SVG elements (chosen)** | Each element is a positioned box holding SVG. | One renderer serves the editor, thumbnails, presenting and export. Browsers shape Thai text natively and move boxes on the GPU. |
| Canvas (Konva or Fabric) | Everything is drawn into one bitmap. | Fast with thousands of objects, but text editing, letter spacing, glass and Thai shaping must be rebuilt by hand. |
| One big SVG | The whole slide is a single SVG. | Simple export, but moving many elements repaints the whole slide. |

For animation, GSAP is the usual pick, but it ships under its own licence rather than an open-source one, and its terms for animation-building tools could not be confirmed. The engine is written here instead, as a pure function from time to element state. That also makes scrubbing exact and testing simple.

## Decisions

**From the owner:** share by link, publish the code to GitHub, host at `slide.koomean.com` on Cloudflare, use established frameworks.

**Builder's calls:**

- React, TypeScript and Vite, with Zustand and Immer for state, Radix for accessible controls, Tiptap for text editing, Paper.js for shape operations, PDF.js for PDF import, jsPDF for PDF export, fflate for the file format.
- Drafts stay on the device in IndexedDB. Only a deck the user shares is uploaded.
- Friends open links without signing in. Links are random and unlisted. Creating links needs the existing koomean.com Google sign-in with the `admin` or `slide` role.
- A share is a snapshot. Updating it is an explicit action, and turning it off deletes the uploaded copy.
- Native file: `.kslide`, a ZIP with `manifest.json`, `deck.json` and the original image and font files.
- Works offline as an installable web app.

## Look

The subject is the photographic slide. On the home screen each deck sits in a white 35 mm slide mount on a light table, with the title on the mount's lower edge. That is the one expressive gesture. The editor around it stays quiet so the slide is the most colourful thing on screen.

| Token | Value | Use |
|---|---|---|
| table | `#eef1f5` | workspace |
| mount | `#ffffff` | panels, mounts |
| ink | `#16233a` | text |
| koomean blue | `#245beb` | actions, selection |
| enter / emphasis / exit | `#1a8f6a` / `#d08a00` / `#d0453c` | animation kinds only, following PowerPoint's convention |

Type is IBM Plex Sans Thai, as on the other koomean.com sites.

```
Desktop                                       Phone
+--------------------------------------+      +--------------+
| home  title        undo  present share|     | home  ...  > |
+----+----------------------+----------+      |              |
|    |                      | Design   |      |    slide     |
|rail|        slide         | Animate  |      |              |
|    |                      |          |      +--------------+
+----+----------------------+----------+      | slides strip |
| timeline / notes                     |      | tool bar     |
+--------------------------------------+      +--------------+
```
On a phone, inspector and insert panels open as bottom sheets.

## Security

- Imported and shared files are untrusted. Every deck passes a validator that rebuilds it from known fields, with limits on size and count. Colours must match a strict pattern so they cannot carry `url()`. Links allow only `http`, `https` and `mailto`.
- SVG images are only ever used as image sources, never placed in the page.
- Sessions use an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, stored hashed. Changes require a matching `Origin`.
- Shared files are served as downloads with `nosniff`, and shared pages are not indexed.
