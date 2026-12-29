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
4. **Let one to three slides explain by moving.** This is what the app does better than others: planets in orbit, a cell that divides, armies on a map, a machine that builds up click by click. Find the idea at the heart of the topic that is hard to say and easy to see, and build it as a scene. One that goes on over two or three slides counts as one. Read {{SCENES}} first. For all other slides use the layouts, because they never go wrong.
{{FOLDER}}5. **Write the file** as `<short-name>.json`, with any picture files beside it.
6. **Check it**: `python3 scripts/finish.py <short-name>.json`, with the path to the script in this skill's folder. It finds mistakes you cannot see in the text, such as words that lie on each other, unknown icons and too much on a slide. Correct what it names and run it again. It puts the picture files in and writes `<short-name>.kslide`. Without Python, go through the list at the end of this page and name the file `.kslide` yourself.
{{/FOLDER}}{{SINGLE}}5. **Write the file.** If you can make files, save the JSON as a UTF-8 text file named `<short-name>.kslide`.
6. **Check it** with the list at the end of the part "How to write the file".
{{/SINGLE}}7. **Hand it over.** Give the user the `.kslide` file and tell them in their language: open https://slide.koomean.com/ai, choose the file under step 3, then press Present. There they can also swap any photo. You see neither the finished slides nor the photos the app finds, so say that, and ask them to look through everything once before they present. Then list shortly what they should check or replace, and nothing else about the slides. If you cannot give files, put the whole JSON into one code block. The user copies it and pastes it on the same page. If it is too long for one reply, finish the current slide, close the JSON properly, and send the rest as `{ "slides": [ … ] }` when the user says "continue". Never shorten the content to make it fit.

When the user wants a change, change your file and give all of it again. When they bring a `.kslide` file that they saved in the app, read "Files saved by the app" in {{APP}}.

## Where to find more

| Read | when |
|---|---|
| {{SCENES}} | you place things yourself, or want glow, 3D or bent text, clicks on buttons, links between slides, keyframes. It has scenes to copy from |
| {{NAMES}} | you need the exact name of an effect, its settings, a path, a shape, a font, an easing or the colours of a style |
{{FOLDER}}| `references/icons.txt` | you are not sure that an icon exists. Search in it, do not read all of it |
{{/FOLDER}}| {{APP}} | the user asks what the app can do, or wants something this page does not mention |

What the app cannot do, so do not promise it: video, sound, web pages inside slides, 3D models, live data, a .pptx or video file as output, several people editing at once.

{{GUIDE}}

## Check before you hand it over

- The file is valid JSON with double quotes and without comments, and no part is left as a placeholder.
- Every slide has a layout and notes. The first is a `cover`, the last an `end`.
- At least half of the slides have a picture, a chart or a scene, and no two search for the same words. The words need no trying out: where the app finds no photo it keeps the place, says so, and lets the user pick one.
- No layout comes three times in a row, except `free` slides that show different things. At least one slide moves with a purpose.
- Figures, names and quotes are true, and uncertain ones are marked in the notes.
- Things you placed yourself lie inside 1280 by 720, below the title, with no words on top of each other.
