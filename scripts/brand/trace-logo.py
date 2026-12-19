"""Trace a flat two-colour logo bitmap to SVG paths (no OpenCV/potrace needed).

Separates the dark (ink) and saturated amber (accent) layers, blurs each
slightly so anti-aliased edges become a smooth scalar field, traces the 0.5
iso-line with marching squares (sub-pixel, linear interpolation), links the
segments into closed loops, simplifies them with Ramer-Douglas-Peucker and
writes one evenodd path per layer.

usage: python trace_logo.py <in-image> <out.json>
"""
import json
import sys

import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
rgb = np.asarray(im).astype(np.float32) / 255.0
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
lum = 0.2126 * r + 0.7152 * g + 0.0722 * b

# Amber: strong red/green over blue. Ink: dark and not amber.
accent = np.clip((np.minimum(r, g) - b) * 1.6, 0, 1)
ink = np.clip((1 - lum) * 1.25 - accent, 0, 1)


def field(arr):
    img = Image.fromarray((arr * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.9))
    f = np.asarray(img).astype(np.float32) / 255.0
    return np.pad(f, 1)  # zero border so every contour closes


def march(f, t=0.5):
    h, w = f.shape
    tl, tr = f[:-1, :-1], f[:-1, 1:]
    br, bl = f[1:, 1:], f[1:, :-1]
    case = (tl > t) * 8 + (tr > t) * 4 + (br > t) * 2 + (bl > t) * 1
    ii, jj = np.nonzero((case > 0) & (case < 15))

    def lerp(a, b_):
        d = b_ - a
        return 0.5 if abs(d) < 1e-9 else (t - a) / d

    # Edge ids: ('h', i, j) = top edge of cell (i, j); ('v', i, j) = left edge.
    pts = {}

    def edge(kind, i, j):
        key = (kind, i, j)
        if key not in pts:
            if kind == "h":
                pts[key] = (j + lerp(f[i, j], f[i, j + 1]), i)
            else:
                pts[key] = (j, i + lerp(f[i, j], f[i + 1, j]))
        return key

    adj = {}

    def link(a, b_):
        adj.setdefault(a, []).append(b_)
        adj.setdefault(b_, []).append(a)

    for i, j in zip(ii.tolist(), jj.tolist()):
        c = int(case[i, j])
        T, R, B, L = edge("h", i, j), edge("v", i, j + 1), edge("h", i + 1, j), edge("v", i, j)
        center = (f[i, j] + f[i, j + 1] + f[i + 1, j] + f[i + 1, j + 1]) / 4
        table = {
            1: [(L, B)], 2: [(B, R)], 3: [(L, R)], 4: [(T, R)],
            6: [(T, B)], 7: [(L, T)], 8: [(L, T)], 9: [(T, B)],
            11: [(T, R)], 12: [(L, R)], 13: [(B, R)], 14: [(L, B)],
            5: [(L, T), (B, R)] if center <= t else [(L, B), (T, R)],
            10: [(L, B), (T, R)] if center <= t else [(L, T), (B, R)],
        }
        for a, b_ in table[c]:
            link(a, b_)

    loops, seen = [], set()
    for start in adj:
        if start in seen:
            continue
        loop, prev, cur = [start], None, start
        seen.add(start)
        while True:
            nxt = [n for n in adj[cur] if n != prev]
            if not nxt:
                break
            n = nxt[0]
            if n == start:
                break
            if n in seen:
                break
            loop.append(n)
            seen.add(n)
            prev, cur = cur, n
        if len(loop) > 8:
            loops.append([(pts[k][0] - 1, pts[k][1] - 1) for k in loop])
    return loops


def rdp(points, eps):
    pts = np.asarray(points)
    if len(pts) < 3:
        return pts
    a, b_ = pts[0], pts[-1]
    ab = b_ - a
    n = np.hypot(*ab)
    rel = pts - a
    d = (np.abs(ab[0] * rel[:, 1] - ab[1] * rel[:, 0]) / n) if n > 0 else np.hypot(rel[:, 0], rel[:, 1])
    k = int(np.argmax(d))
    if d[k] > eps:
        left = rdp(pts[: k + 1], eps)
        right = rdp(pts[k:], eps)
        return np.vstack([left[:-1], right])
    return np.vstack([a, b_])


def simplify_closed(loop, eps=0.35):
    pts = np.asarray(loop)
    # Split the ring at its farthest-apart pair so RDP keeps the shape.
    far = int(np.argmax(np.hypot(*(pts - pts[0]).T)))
    first = rdp(pts[: far + 1], eps)
    second = rdp(np.vstack([pts[far:], pts[:1]]), eps)
    return np.vstack([first[:-1], second[:-1]])


def to_path(loops, ox, oy, min_area=30.0):
    parts = []
    for loop in loops:
        p = simplify_closed(loop)
        x, y = p[:, 0], p[:, 1]
        area = 0.5 * abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))
        if area < min_area or len(p) < 3:
            continue
        coords = " ".join(f"{px - ox:.1f} {py - oy:.1f}" for px, py in p)
        parts.append(f"M{coords}Z")
    return "".join(parts)


ink_loops = march(field(ink))
acc_loops = march(field(accent))
allpts = np.vstack([np.asarray(l) for l in ink_loops + acc_loops])
x0, y0 = allpts.min(axis=0)
x1, y1 = allpts.max(axis=0)
pad = 4
ox, oy = x0 - pad, y0 - pad
result = {
    "width": round(float(x1 - x0 + 2 * pad), 1),
    "height": round(float(y1 - y0 + 2 * pad), 1),
    "ink": to_path(ink_loops, ox, oy),
    "accent": to_path(acc_loops, ox, oy),
    "inkLoops": len(ink_loops),
    "accentLoops": len(acc_loops),
}
with open(out, "w", encoding="utf-8") as fh:
    json.dump(result, fh)
print({k: v for k, v in result.items() if k not in ("ink", "accent")},
      "ink chars", len(result["ink"]), "accent chars", len(result["accent"]))
