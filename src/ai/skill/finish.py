#!/usr/bin/env python3
"""Checks slides written for Koo Mean Slide, puts picture files in and writes the .kslide file.

    python3 finish.py talk.json              checks talk.json and writes talk.kslide
    python3 finish.py talk.json --check      only checks

Needs nothing but Python 3.8 or later. With Pillow installed, large pictures are made smaller.
"""
import argparse
import base64
import difflib
import io
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

LAYOUTS = ('cover agenda section bullets text cards columns steps timeline compare numbers chart table quote picture diagram quiz end free').split()
# How many items a layout holds before the app divides it over several slides, and what a layout cannot do without.
MOST = {'agenda': 8, 'bullets': 6, 'cards': 6, 'steps': 6, 'timeline': 6, 'numbers': 4, 'diagram': 6, 'quiz': 6, 'columns': 4}
NEEDS = {
    'agenda': ['items'], 'bullets': ['items'], 'cards': ['items'], 'steps': ['items'], 'timeline': ['items'], 'numbers': ['items'], 'diagram': ['items', 'kind'], 'quiz': ['items', 'answer'],
    'text': ['text'], 'quote': ['text'], 'columns': ['columns'], 'compare': ['left', 'right'], 'chart': ['chart'], 'table': ['table'], 'free': ['elements'], 'picture': ['picture'],
}
WITH_PICTURE = {'cover', 'section', 'bullets', 'text', 'picture', 'quote', 'end', 'agenda', 'numbers', 'columns'}
TYPES = {b'\x89PNG': 'image/png', b'\xff\xd8\xff': 'image/jpeg', b'GIF8': 'image/gif'}
MAX_FILE, MAX_ALL, MAX_SIDE = 12_000_000, 44_000_000, 1600

errors, hints = [], []


def error(where, text):
    errors.append(f'{where}: {text}')


def hint(where, text):
    hints.append(f'{where}: {text}')


def read(path):
    text = path.read_text(encoding='utf-8-sig')
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        line = text.splitlines()[e.lineno - 1] if text.strip() else ''
        sys.exit(f'Not valid JSON, line {e.lineno}, column {e.colno}: {e.msg}\n  {line[max(0, e.colno - 60):e.colno + 40]}\nUse double quotes around names and texts, \\n for a new line, and single quotes inside SVG.')


def elements_in(slide):
    """Everything placed by hand, with the parts of groups."""
    todo, out = [e for e in slide.get('elements') or [] if isinstance(e, dict)], []
    while todo and len(out) < 5000:
        e = todo.pop(0)
        out.append(e)
        todo[:0] = [k for k in e.get('elements') or [] if isinstance(k, dict)]
    return out


def pictures_in(slide):
    items = [i for i in slide.get('items') or [] if isinstance(i, dict)]
    found = [slide.get('picture')] + [i.get('picture') for i in items]
    for e in elements_in(slide):
        if isinstance(e.get('picture'), dict):
            found.append(e['picture'])
        elif e.get('type') == 'picture' or any(k in e for k in ('search', 'svg', 'file', 'data')):
            found.append(e)
    return [p for p in found if isinstance(p, dict)]


# ---------------------------------------------------------------- pictures

def put_in(picture, folder, where):
    """Replaces the name of a picture file by the picture itself. Only pictures in the folder of the slides are taken."""
    name = str(picture.get('file'))
    path = (folder / name).resolve()
    if folder.resolve() not in path.parents:
        return error(where, f'the picture "{name}" is outside the folder of the slides. Copy it there first.')
    if not path.is_file():
        return error(where, f'there is no picture file "{name}".')
    data = path.read_bytes()
    if path.suffix.lower() == '.svg':
        picture['svg'] = data.decode('utf-8', 'replace')
        del picture['file']
        return None
    mime = next((m for start, m in TYPES.items() if data.startswith(start)), 'image/webp' if data[:4] == b'RIFF' and data[8:12] == b'WEBP' else None)
    if not mime:
        return error(where, f'"{name}" is not a PNG, JPG, GIF, WebP or SVG picture.')
    data, mime = smaller(data, mime)
    if len(data) > MAX_FILE:
        return error(where, f'"{name}" has {len(data) // 1_000_000} MB. Make it smaller than {MAX_FILE // 1_000_000} MB, {MAX_SIDE} pixels are enough.')
    picture['data'] = f'data:{mime};base64,{base64.b64encode(data).decode()}'
    del picture['file']
    return None


def smaller(data, mime):
    if len(data) < 700_000 or mime == 'image/gif':
        return data, mime
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return data, mime
    try:
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
        image.thumbnail((MAX_SIDE, MAX_SIDE))
        clear = image.mode in ('RGBA', 'LA', 'P')
        out = io.BytesIO()
        image.convert('RGBA' if clear else 'RGB').save(out, 'PNG' if clear else 'JPEG', quality=86, optimize=True)
    except Exception:  # a picture Pillow cannot read may still be fine for the app
        return data, mime
    return (out.getvalue(), 'image/png' if clear else 'image/jpeg') if out.tell() < len(data) else (data, mime)


def check_picture(picture, where, seen):
    if picture.get('file') or str(picture.get('data', '')).startswith('data:image/'):
        return
    svg = str(picture.get('svg') or '')
    if svg:
        try:
            ET.fromstring(svg if 'xmlns:xlink' in svg or 'xlink:' not in svg else svg.replace('<svg', '<svg xmlns:xlink="http://www.w3.org/1999/xlink"', 1))
        except ET.ParseError as e:
            error(where, f'the SVG drawing is not complete ({e}).')
        if 'viewBox' not in svg:
            error(where, "the SVG drawing has no viewBox, such as viewBox='0 0 800 600'.")
        return
    if any(re.match(r'https?:|www\.', str(picture.get(k, ''))) for k in ('data', 'url', 'src', 'link', 'search')):
        return error(where, 'addresses of pictures on the web do not load. Give "search" with words to find a photo.')
    words = str(picture.get('search') or '').strip()
    if not words:
        return error(where, 'the picture has neither "search", "svg" nor "file".')
    if re.search(r'[^\x00-\u024f\u2010-\u201f]', words):
        error(where, f'search for photos in English, not "{words}".')
    if len(words.split()) > 5:
        hint(where, f'"{words}" are many words to search for. Two to four find more.')
    if words.lower() in seen:
        hint(where, f'the same photo words as {seen[words.lower()]}: "{words}". Take others, or the photos repeat.')
    seen.setdefault(words.lower(), where)
    return None


# ------------------------------------------------------------------- slides

def known_icons():
    try:
        return set((Path(__file__).resolve().parent.parent / 'references' / 'icons.txt').read_text(encoding='utf-8').split())
    except OSError:
        return set()


def check_icons(slide, where, icons):
    names = [slide.get('icon')] + [x.get('icon') for k in ('items', 'columns') for x in slide.get(k) or [] if isinstance(x, dict)]
    names += [side.get('icon') for side in (slide.get('left'), slide.get('right')) if isinstance(side, dict)] + [e.get('icon') for e in elements_in(slide)]
    for name in {n for n in names if isinstance(n, str) and n}:
        if icons and name not in icons:
            close = difflib.get_close_matches(name, icons, 3, 0.6) or [i for i in sorted(icons) if name.split('-')[0] in i.split('-')][:3]
            hint(where, f'the icon "{name}" is not in the list, so the app takes an older name or a similar one, or none. {"Nearest: " + ", ".join(close) if close else ""}'.strip())


def check_chart(chart, where):
    if not isinstance(chart, dict):
        return error(where, '"chart" has to be an object with type, labels and values.')
    labels, series = chart.get('labels') or [], chart.get('series')
    lists = [s.get('values') for s in series if isinstance(s, dict)] if isinstance(series, list) else [chart.get('values')]
    for values in lists or [None]:
        if not isinstance(values, list) or not values:
            error(where, 'the chart has no "values".')
        elif any(isinstance(v, bool) or not isinstance(v, (int, float, type(None))) for v in values):
            error(where, 'chart values have to be plain numbers. Put the unit into "unit".')
        elif len(values) != len(labels):
            error(where, f'the chart has {len(labels)} labels and {len(values)} values.')
    if chart.get('type') in ('pie', 'donut') and len(lists) > 1:
        hint(where, 'a pie shows one series. The others get slides of their own.')
    return None


def words_in(value, key=''):
    if isinstance(value, str):
        return [] if key in ('svg', 'data', 'd') else [value]
    inside = value.items() if isinstance(value, dict) else [(key, v) for v in value] if isinstance(value, list) else []
    return [t for k, v in inside for t in words_in(v, k)]


def check_slide(slide, n, icons, seen, count):
    title = str(slide.get('title') or slide.get('text') or '')[:40]
    where, layout = f'Slide {n}' + (f' ("{title}")' if title else ''), slide.get('layout')
    if layout not in LAYOUTS:
        near = difflib.get_close_matches(str(layout), LAYOUTS, 1)
        return error(where, f'unknown layout "{layout}".' + (f' Do you mean "{near[0]}"?' if near else f' Known: {", ".join(LAYOUTS)}.'))
    for field in NEEDS.get(layout, []):
        if not slide.get(field) and not (layout == 'columns' and slide.get('items')) and not (layout == 'free' and slide.get('picture')):
            error(where, f'the layout "{layout}" needs "{field}".')
    if layout not in ('quote', 'picture', 'free') and not slide.get('title'):
        error(where, 'no title.')
    if not str(slide.get('notes') or '').strip():
        error(where, 'no notes for the speaker.')
    items = slide.get('columns' if layout == 'columns' else 'items') or []
    if isinstance(items, list) and len(items) > MOST.get(layout, 99):
        hint(where, f'{len(items)} items. "{layout}" holds {MOST[layout]}, so the app divides it over several slides.')
    texts = [i if isinstance(i, str) else ' '.join(str(i.get(k) or '') for k in ('title', 'text')) for i in items if isinstance(i, (str, dict))] if isinstance(items, list) else []
    long = [t for t in texts if width_of(t, 1) > 62]
    if long and layout not in ('quiz', 'columns'):
        hint(where, f'long for a slide, move the details to the notes: "{long[0][:60]}…"')
    if layout == 'quiz' and (not isinstance(slide.get('answer'), int) or not 1 <= slide['answer'] <= len(items)):
        error(where, f'"answer" has to be the number of the right choice, from 1 to {len(items)}.')
    if layout == 'diagram' and slide.get('kind') not in ('cycle', 'pyramid', 'funnel', 'venn', 'matrix'):
        error(where, '"kind" has to be cycle, pyramid, funnel, venn or matrix.')
    if slide.get('chart') or layout == 'chart':
        check_chart(slide.get('chart'), where)
    table = slide.get('table')
    if isinstance(table, dict):
        widths = {len(r) for r in table.get('rows') or [] if isinstance(r, list)} | ({len(table['head'])} if table.get('head') else set())
        if len(widths) > 1:
            error(where, 'the rows of the table have different lengths.')
    if slide.get('picture') and layout not in WITH_PICTURE:
        hint(where, f'"{layout}" has no room for a picture, so a photo is left out.')
    for picture in pictures_in(slide):
        check_picture(picture, where, seen)
    check_icons(slide, where, icons)
    check_scene(slide, where, count)
    if any(re.search(r'\\(?:frac|sqrt|times|cdot|text|sum|int|left|right|alpha|beta|pi|Delta|rightarrow|approx|le|ge)\b', t) for t in words_in(slide)):
        hint(where, 'LaTeX is shown as it is written. Use plain signs, such as x², √2, ½.')
    return None


# ------------------------------------------------------------------- scenes

def number(v, other=0.0):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else other


def width_of(text, size):
    """About how wide a line is. Signs above and below Thai letters take no room."""
    wide = 0.0
    for ch in text.replace('**', ''):
        if unicodedata.category(ch) in ('Mn', 'Me', 'Cf'):
            continue
        wide += 1.0 if unicodedata.east_asian_width(ch) in 'WF' else 0.3 if ch in " .,:;'|!ilIjtf()" else 0.66 if ch.isupper() else 0.8 if ch in 'mwMW' else 0.54
    return wide * size


def box_of(e):
    """Where the words of a text lie, or None for something else."""
    if e.get('type', 'text') != 'text' or not isinstance(e.get('text'), str) or e.get('rotate') or e.get('curve'):
        return None
    size, x, y = number(e.get('size'), 26), number(e.get('x'), 72), number(e.get('y'), 72)
    w = number(e.get('w')) or max(80, 1220 - x)
    lines = [width_of(line, size) * (1.06 if e.get('bold') else 1) for line in e['text'].split('\n')]
    rows, used = sum(max(1, -(-line // max(1, w))) for line in lines), min(w, max(lines))
    left = x + (w - used) * {'center': 0.5, 'right': 1}.get(e.get('align'), 0)
    return left, y, left + used, y + rows * size * number(e.get('lineHeight'), 1.35)


def called(e):
    return f'"{str(e.get("text") or e.get("name") or e.get("shape") or e.get("type") or "a group")[:30]}"'


# What a part of `then` may do, and how.
DOES = {'move', 'orbit', 'keys', 'emphasis', 'loop', 'out', 'in', 'x', 'y'}
HOW = {'step', 'on', 'ms', 'keysMs', 'delay', 'ease', 'repeat', 'alternate', 'orient', 'from', 'options', 'by', 'stagger', 'order'}


def later(e):
    """What an element does on later clicks."""
    then = e.get('then')
    return [p for p in (then if isinstance(then, list) else [then]) if isinstance(p, dict)]


def clicks_of(e):
    """The clicks of the slide that an element waits for. Those on another thing are not among them."""
    on, used = e.get('on'), set()
    step = e['step'] if isinstance(e.get('step'), int) else 1 if on else 0
    if step and not on:
        used.add(step)
    for p in later(e):
        lead, asked = p.get('on', on), p.get('step') if isinstance(p.get('step'), int) else None
        step = max(step, step + 1 if asked is None else asked) if lead == on else asked or 1
        on = lead
        if step and not on:
            used.add(step)
    return used


def end_of(e):
    """Where the top left corner stands in the end, or None where that takes more than adding up."""
    if not all(isinstance(e.get(k), (int, float)) for k in 'xy'):
        return None
    x, y = float(e['x']), float(e['y'])
    for i, p in enumerate([e] + later(e)):
        move = p.get('move')
        if p.get('keys') or p.get('out'):
            return None
        if move is None:
            x, y = (number(p.get('x'), x), number(p.get('y'), y)) if i else (x, y)
        elif not (p.get('alternate') or p.get('loop') is True):
            if isinstance(move, str):
                move = [float(n) for n in re.findall(r'-?\d+(?:\.\d+)?', move)] if re.fullmatch(r'[MLCSQT\d\s.,-]+', move) else []
            elif move and isinstance(move[-1], list):
                move = move[-1]
            if len(move) < 2:
                return None
            x, y = x + number(move[-2]), y + number(move[-1])
    return x, y


def check_later(e, what, where):
    then = e.get('then')
    if then is not None and not (isinstance(then, dict) or isinstance(then, list) and all(isinstance(p, dict) for p in then)):
        error(where, f'"then" has to be a list of objects with "move", "keys" and the like, in {what}.')
    for p in later(e):
        idle = sorted(set(p) - DOES - HOW)
        if idle:
            hint(where, f'not known in "then" of {what}: {", ".join(idle)}. "keys" changes size, colour or turn.')
        if not DOES & set(p):
            hint(where, f'a part of "then" does nothing in {what}. Give it "move", "keys", "emphasis" or "out".')


def check_scene(slide, where, count):
    placed = [e for e in slide.get('elements') or [] if isinstance(e, dict)]
    everything = elements_in(slide)
    names, seen = {e.get('name') for e in everything if e.get('name')}, []
    free = slide.get('layout') == 'free'
    top = 140 if slide.get('title') and free else 0
    if slide.get('source') and free:
        wide = width_of(f'Source: {slide["source"]}', 17)
        seen.append(('the source at the foot of the slide', (72, 640 if wide < 1000 else 617, 72 + min(wide, 1016), 666)))
    for e in everything:
        what = called(e)
        for on in {p['on'] for p in [e] + later(e) if p.get('on')}:
            if on not in names:
                error(where, f'{what} waits for a click on "{on}", but nothing has that name.')
        check_later(e, what, where)
        if isinstance(e.get('link'), int) and not 1 <= e['link'] <= count:
            error(where, f'{what} leads to slide {e["link"]}, and there are {count}.')
        if e.get('type') == 'text' and number(e.get('size'), 26) < 20:
            hint(where, f'{what} is too small to read from the back of a room. Use a size of 24 or more.')
        if e.get('type') == 'chart':
            check_chart(e.get('chart'), where)
    for e in placed:
        moves = any(k in e for k in ('move', 'orbit', 'keys', 'until', 'out', 'on', 'then'))
        box = box_of(e)
        if box:
            what, (x1, y1, x2, y2) = f'"{e["text"][:30]}"', box
            if x1 < -5 or y1 < -5 or x2 > 1285 or y2 > 725:
                hint(where, f'{what} runs out of the slide: about x {x1:.0f} to {x2:.0f}, y {y1:.0f} to {y2:.0f}.')
            elif y1 < top - 20 and x1 < 1000:
                hint(where, f'{what} starts at y {y1:.0f}, where the title is. Begin at {top}.')
            if not moves:
                for other, (a1, b1, a2, b2) in seen:
                    if min(x2, a2) - max(x1, a1) > 12 and min(y2, b2) - max(y1, b1) > 12:
                        hint(where, f'{what} seems to lie on {other}. Move one of them or make it narrower.')
                seen.append((what, box))
        elif e.get('w') and e.get('h') and not moves and not e.get('rotate'):
            x, y, w, h = (number(e.get(k)) for k in 'xywh')
            if x >= 1280 or y >= 720 or x + w <= 0 or y + h <= 0:
                hint(where, f'the {e.get("shape") or e.get("type")} at x {x:.0f}, y {y:.0f} lies outside the slide.')
        x, y = end_of(e) or (0, 0)
        if moves and (x >= 1280 or y >= 720 or x + number(e.get('w'), 80) <= 0 or y + number(e.get('h'), 80) <= 0):
            hint(where, f'{called(e)} ends outside the slide, at about x {x:.0f}, y {y:.0f}. "move" is a distance from where it stands, not a place.')
    steps = set().union(*(clicks_of(e) for e in everything))
    if len(steps) > 7:
        hint(where, f'{len(steps)} clicks on one slide. Two to five are easier to follow.')


def check_deck(deck):
    slides = [s for s in deck['slides'] if isinstance(s, dict)]
    icons, seen, layouts = known_icons(), {}, [s.get('layout') for s in slides]
    for n, slide in enumerate(slides, 1):
        check_slide(slide, n, icons, seen, len(slides))
    if deck.get('format') != 'kslide-ai':
        error('File', 'begin with "format": "kslide-ai", "version": 1.')
    if not deck.get('title'):
        error('File', 'no "title".')
    if layouts[0] != 'cover':
        hint('File', 'the first slide is no "cover".')
    for i in range(2, len(layouts)):
        if layouts[i] == layouts[i - 1] == layouts[i - 2] and layouts[i] != 'free':
            hint(f'Slides {i - 1} to {i + 1}', f'three times "{layouts[i]}" in a row. Show one of them another way.')
    if len(slides) > 5 and layouts.count('bullets') > len(slides) / 3:
        hint('File', f'{layouts.count("bullets")} of {len(slides)} slides are "bullets". Turn some into cards, steps, compare, numbers or a scene.')
    shown = sum(1 for s in slides if pictures_in(s) or s.get('elements') or s.get('chart'))
    if len(slides) > 5 and shown < len(slides) / 2:
        hint('File', f'only {shown} of {len(slides)} slides have a picture, a chart or a scene. Half of them should.')
    return slides


def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8')
    ask = argparse.ArgumentParser(description='Checks slides for Koo Mean Slide and writes the .kslide file.')
    ask.add_argument('slides', type=Path, help='the JSON file')
    ask.add_argument('--out', type=Path, help='where to write, usually beside the JSON file')
    ask.add_argument('--check', action='store_true', help='only check')
    args = ask.parse_args()
    if not args.slides.is_file():
        sys.exit(f'There is no file "{args.slides}".')
    if args.slides.read_bytes()[:2] == b'PK':
        sys.exit('This .kslide file was saved in the app and is a ZIP file. See "Files saved by the app" in references/app.md.')
    deck = read(args.slides)
    if not isinstance(deck, dict) or not isinstance(deck.get('slides'), list) or not any(isinstance(s, dict) for s in deck['slides']):
        sys.exit('The file needs "slides", a list with at least one slide.')

    slides = check_deck(deck)
    for n, slide in enumerate(slides, 1):
        for picture in pictures_in(slide):
            if picture.get('file'):
                put_in(picture, args.slides.parent, f'Slide {n}')
    text = json.dumps(deck, ensure_ascii=False, indent=1)
    if len(text) > MAX_ALL:
        error('File', f'{len(text) // 1_000_000} MB with all pictures. Keep it under {MAX_ALL // 1_000_000} MB.')

    for line in errors:
        print('Correct   ' + line)
    for line in hints:
        print('Look at   ' + line)
    if errors:
        sys.exit(f'\n{len(errors)} to correct. Nothing was written.')
    print(f'{len(slides)} slides are fine.' if not hints else f'\n{len(slides)} slides work. {len(hints)} remarks above are worth a look.')
    if not args.check:
        out = args.out or args.slides.with_suffix('.kslide')
        out.write_text(text, encoding='utf-8')
        print(f'Written: {out}')


if __name__ == '__main__':
    main()
