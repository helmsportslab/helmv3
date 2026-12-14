#!/usr/bin/env python3
"""Compare two screenshots. Prints one JSON object. Exit 0 = within tolerance, 1 = over, 2 = error.

usage: pngdiff.py BASELINE CURRENT --out DIFF.png [--max-pct 0.5] [--tol 12] [--mask x,y,w,h ...]

A pixel counts as changed when any colour channel differs by more than --tol (0-255).
The diff image is the current screenshot dimmed, with changed pixels painted red.
Needs Pillow (helm-ios setup installs it into .helm/venv).
"""
import argparse
import json
import sys

try:
    from PIL import Image, ImageChops, ImageDraw
except ImportError:
    print(json.dumps({"error": "Pillow missing: run helm-ios setup"}))
    sys.exit(2)


def parse_mask(text):
    parts = [int(p) for p in text.split(",")]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError("mask must be x,y,w,h")
    return tuple(parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("baseline")
    ap.add_argument("current")
    ap.add_argument("--out", required=True)
    ap.add_argument("--max-pct", type=float, default=0.5)
    ap.add_argument("--tol", type=int, default=12)
    ap.add_argument("--mask", action="append", type=parse_mask, default=[])
    args = ap.parse_args()

    try:
        a = Image.open(args.baseline).convert("RGB")
        b = Image.open(args.current).convert("RGB")
    except OSError as exc:
        print(json.dumps({"error": str(exc)}))
        return 2

    if a.size != b.size:
        print(json.dumps({"pass": False, "reason": "size_mismatch", "baseline": a.size, "current": b.size}))
        return 1

    for img in (a, b):
        d = ImageDraw.Draw(img)
        for x, y, w, h in args.mask:
            d.rectangle([x, y, x + w - 1, y + h - 1], fill=(0, 0, 0))

    diff = ImageChops.difference(a, b)
    r, g, bl = diff.split()
    peak = ImageChops.lighter(ImageChops.lighter(r, g), bl)
    changed_mask = peak.point(lambda v: 255 if v > args.tol else 0)
    changed = changed_mask.histogram()[255]
    total = a.size[0] * a.size[1]
    pct = 100.0 * changed / total
    bbox = changed_mask.getbbox()

    dimmed = Image.blend(b, Image.new("RGB", b.size, (255, 255, 255)), 0.65)
    red = Image.new("RGB", b.size, (255, 0, 40))
    Image.composite(red, dimmed, changed_mask).save(args.out)

    ok = pct <= args.max_pct
    print(json.dumps({
        "pass": ok,
        "changed_pct": round(pct, 4),
        "changed_pixels": changed,
        "bbox": bbox,
        "max_pct": args.max_pct,
        "diff_image": args.out,
    }))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
