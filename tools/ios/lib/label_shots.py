"""Copy a run's screenshots into one folder per screen, each named by its setting, with a labelled sheet per screen.

    label_shots.py <shots dir> <routes file> <out dir> [role]

<out dir>/<NN> <Screen> (<route>)/<NN> <Setting>.png, and <out dir>/sheets/<NN> <Screen>.png with the screen's name,
route and role on top and every setting captioned. Shots are matched to routes by the kit's slug (common.sh slugify).
"""

import os
import re
import shutil
import sys

from PIL import Image, ImageDraw, ImageFont

SETTINGS = [
    ("light__large", "Light"),
    ("dark__large", "Dark"),
    ("light__accessibility-extra-extra-extra-large", "Light, largest text"),
    ("dark__accessibility-extra-extra-extra-large", "Dark, largest text"),
    ("a11y-bold-text", "Bold Text"),
    ("a11y-increase-contrast", "Increase Contrast"),
    ("a11y-reduce-transparency", "Reduce Transparency"),
]
NAMES = {"": "Home", "coachhelm": "CoachHelm", "team-hub": "Team Hub", "settings": "Settings"}


def slugify(route):
    s = re.sub(r"[^A-Za-z0-9]+", "-", route.lstrip("/")).rstrip("-")
    return s or "root"


def screen_name(route):
    tail = route.rstrip("/").split("/golf/dashboard", 1)[-1].strip("/")
    if tail in NAMES:
        return NAMES[tail]
    return " ".join(w.capitalize() for w in re.split(r"[-/]", tail))


def font(size):
    for path in ("/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc"):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def main():
    shots, routes_file, out = sys.argv[1:4]
    role = sys.argv[4] if len(sys.argv) > 4 else ""
    with open(routes_file) as f:
        routes = [ln.strip() for ln in f if ln.strip() and not ln.strip().startswith("#")]
    # The folder is this script's output alone: start it fresh, so a screen dropped from the routes leaves nothing behind.
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(os.path.join(out, "sheets"), exist_ok=True)
    head, cap = font(44), font(26)
    made = 0
    for n, route in enumerate(routes, 1):
        name, slug = screen_name(route), slugify(route)
        folder = os.path.join(out, f"{n:02d} {name} ({route.replace('/', '∕')})")
        os.makedirs(folder, exist_ok=True)
        tiles = []
        for k, (key, label) in enumerate(SETTINGS, 1):
            src = os.path.join(shots, f"{slug}__{key}.png")
            if not os.path.exists(src):
                continue
            shutil.copyfile(src, os.path.join(folder, f"{k:02d} {label}.png"))
            made += 1
            im = Image.open(src).convert("RGB")
            tiles.append((label, im.resize((402, round(im.height * 402 / im.width)))))
        if not tiles:
            continue
        w, gap, top = 402, 24, 120
        h = max(t.height for _, t in tiles)
        sheet = Image.new("RGB", (gap + len(tiles) * (w + gap), top + h + gap), "white")
        draw = ImageDraw.Draw(sheet)
        draw.text((gap, 20), f"{name}  ·  {route}{'  ·  ' + role if role else ''}", font=head, fill="black")
        for i, (label, tile) in enumerate(tiles):
            x = gap + i * (w + gap)
            draw.text((x, top - 38), label, font=cap, fill=(60, 60, 60))
            sheet.paste(tile, (x, top))
        sheet.save(os.path.join(out, "sheets", f"{n:02d} {name}.png"))
    print(f"{made} screenshots of {len(routes)} screens labelled in {out}")


if __name__ == "__main__":
    main()
