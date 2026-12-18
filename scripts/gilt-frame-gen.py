"""19th-century gilt frames, rendered as lit relief.

Each frame is modelled as a height field: a moulding profile across the rail (outer edge to
sight edge) plus carved ornament, which is drawn as shapes and softened into rounded relief.
The four rails are mitred into a square and lit from the top left like gold leaf over red
bole: bright, warm highlights on the high points, the red-brown bole showing in the hollows.

Run: python scripts/gilt-frame-gen.py public/frames [name ...]   (needs numpy, opencv-python, cairocffi)

Output is a border image: W x W corners and a W-long middle section on each side that tiles
seamlessly (every pattern repeats an exact number of times along W). CSS uses it with
`border-image: url(...) <W> round`.
"""
import math
import sys
from pathlib import Path

import cairocffi as cairo
import cv2
import numpy as np

W = 240               # rail width in the image, and the length of the repeating section
S = 3 * W             # the square image
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "public/frames")
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


# ---------------------------------------------------------------- drawing helpers
class Canvas:
    """An antialiased mask the length of a whole rail (S) and the depth of the moulding (W)."""

    def __init__(self, w=S, h=W):
        self.surf = cairo.ImageSurface(cairo.FORMAT_A8, w, h)
        self.cr = cairo.Context(self.surf)
        self.cr.set_source_rgba(0, 0, 0, 1)

    def array(self):
        self.surf.flush()
        stride = self.surf.get_stride()
        h, w = self.surf.get_height(), self.surf.get_width()
        a = np.frombuffer(self.surf.get_data(), np.uint8).reshape(h, stride)[:, :w]
        return a.astype(np.float32) / 255.0


def repeat_x(n, fn):
    """Call fn(x0, period) for each repeat along the rail (period divides W, so tiles join)."""
    p = W / n
    for i in range(-1, 3 * n + 1):
        fn(i * p, p)


def soften(mask, r):
    return cv2.GaussianBlur(mask, (0, 0), r) if r > 0 else mask


def dome(mask, r):
    """Turn a flat shape into a rounded, carved-looking lump."""
    d = cv2.distanceTransform((mask > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    d = np.sqrt(np.minimum(d, r) / r)
    return soften(d * (mask > 0.02) + mask * 0.15, 0.9)


# ---------------------------------------------------------------- profile pieces
def profile(spec):
    """Height across the rail from a list of (v0, v1, kind, h0, h1)."""
    v = np.arange(W, dtype=np.float32) + 0.5
    h = np.zeros(W, np.float32)
    for v0, v1, kind, a, b in spec:
        sel = (v >= v0 * W / 100) & (v < v1 * W / 100)
        t = (v[sel] - v0 * W / 100) / ((v1 - v0) * W / 100)
        if kind == "torus":      # rounded, raised
            h[sel] = a + (b - a) * t + 0.5 * (abs(b - a) + 6) * np.sin(np.pi * t)
        elif kind == "cove":     # hollowed
            h[sel] = a + (b - a) * t - 0.5 * (abs(b - a) + 10) * np.sin(np.pi * t)
        elif kind == "ogee":
            h[sel] = a + (b - a) * (0.5 - 0.5 * np.cos(np.pi * t))
        else:                    # flat or sloped
            h[sel] = a + (b - a) * t
    return np.tile(h[:, None], (1, S))


def zone(v0, v1):
    return v0 * W / 100, v1 * W / 100


# ---------------------------------------------------------------- ornament
def acanthus_scroll(v0, v1, n):
    """Running scroll of acanthus: a wave stem with curling leaves and a flower in each curl."""
    y0, y1 = zone(v0, v1)
    c = Canvas()
    cr = c.cr
    h = y1 - y0
    mid = (y0 + y1) / 2

    def one(x, p):
        # stem: an S-wave across the band
        cr.set_line_width(h * 0.13)
        cr.move_to(x, mid + h * 0.22)
        cr.curve_to(x + p * 0.25, mid + h * 0.22, x + p * 0.25, mid - h * 0.22, x + p * 0.5, mid - h * 0.22)
        cr.curve_to(x + p * 0.75, mid - h * 0.22, x + p * 0.75, mid + h * 0.22, x + p, mid + h * 0.22)
        cr.stroke()
        for k, sgn in ((0.25, -1), (0.75, 1)):
            cx = x + p * k
            # curling leaf with three lobes
            for j, (dx, dy, s) in enumerate(((0.0, 0.0, 1.0), (0.1, 0.12, 0.75), (-0.1, 0.1, 0.7))):
                cr.save()
                cr.translate(cx + dx * p, mid + sgn * (h * 0.05) + dy * h * sgn)
                cr.rotate(sgn * (0.5 + j * 0.45))
                cr.scale(p * 0.2 * s, h * 0.2 * s)
                cr.arc(0, 0, 1, 0, 2 * math.pi)
                cr.restore()
                cr.fill()
            # flower in the curl
            fx, fy = x + p * (k + 0.25 * -sgn * 0.0), mid - sgn * h * 0.28
            for a in range(6):
                ang = a * math.pi / 3
                cr.arc(fx + math.cos(ang) * h * 0.08, fy + math.sin(ang) * h * 0.08, h * 0.065, 0, 2 * math.pi)
                cr.fill()

    repeat_x(n, one)
    m = c.array()
    vein = Canvas()
    vein.cr.set_line_width(max(1.0, h * 0.025))

    def veins(x, p):
        for k, sgn in ((0.25, -1), (0.75, 1)):
            cx = x + p * k
            vein.cr.move_to(cx - p * 0.12, mid + sgn * h * 0.05)
            vein.cr.curve_to(cx - p * 0.02, mid + sgn * h * 0.12, cx + p * 0.05, mid + sgn * h * 0.2, cx + p * 0.14, mid + sgn * h * 0.2)
            vein.cr.stroke()

    repeat_x(n, veins)
    return dome(m, h * 0.16) * (h * 0.26) - soften(vein.array(), 0.8) * h * 0.06


def lobed(groups):
    """Raise each group of shapes separately and keep the highest, so grooves show between lobes."""
    out = None
    for c, r, amp in groups:
        d = dome(c.array(), r) * amp
        out = d if out is None else np.maximum(out, d)
    return out


def ellipse(cr, x, y, rx, ry, ang):
    cr.save()
    cr.translate(x, y)
    cr.rotate(ang)
    cr.scale(rx, ry)
    cr.arc(0, 0, 1, 0, 2 * math.pi)
    cr.restore()
    cr.fill()


def acanthus_run(v0, v1, n, lean=1):
    """Dense, high-relief acanthus: fan-shaped leaves curling over one another along the band."""
    y0, y1 = zone(v0, v1)
    h = y1 - y0
    groups = [Canvas(), Canvas(), Canvas()]
    curl = Canvas()

    def one(x, p):
        bx, by = x, y1 - h * 0.12
        k = 0
        # fan of lobes rising from the base and leaning forward
        for i, (deg, ln) in enumerate(((-165, 0.42), (-140, 0.62), (-115, 0.74), (-90, 0.8), (-65, 0.82), (-42, 0.76), (-20, 0.6))):
            a = math.radians(deg if lean > 0 else -180 - deg)
            L = p * ln * 0.62
            cx, cy = bx + math.cos(a) * L * 0.55, by + math.sin(a) * L * 0.55 * (h / (p * 0.62))
            ellipse(groups[i % 3].cr, cx, max(y0 + h * 0.18, cy), L * 0.5, h * 0.16, a)
        # the leaf tip curls over into a round scroll
        ellipse(curl.cr, x + p * (0.62 if lean > 0 else 0.38), y0 + h * 0.42, h * 0.26, h * 0.26, 0)
        # small leaf turned back underneath
        ellipse(groups[1].cr, x + p * 0.82 * lean if lean > 0 else x + p * 0.18, y1 - h * 0.22, p * 0.16, h * 0.14, 0.3 * lean)
    repeat_x(n, one)
    leaves = lobed([(g, h * 0.12, h * 0.3) for g in groups])
    eye = Canvas()

    def eyes(x, p):
        eye.cr.arc(x + p * (0.62 if lean > 0 else 0.38), y0 + h * 0.42, h * 0.1, 0, 2 * math.pi)
        eye.cr.fill()
    repeat_x(n, eyes)
    scroll = dome(curl.array(), h * 0.22) * h * 0.4 - dome(eye.array(), h * 0.08) * h * 0.12
    return np.maximum(leaves, scroll)


def leaf_and_tongue(v0, v1, n, inward=True):
    """Pointed leaves (water leaf) with a tongue between: classic 19th-century sight edge."""
    y0, y1 = zone(v0, v1)
    c = Canvas()
    cr = c.cr
    h = y1 - y0
    base, tip = (y0, y1) if inward else (y1, y0)

    def one(x, p):
        cx = x + p / 2
        cr.move_to(cx - p * 0.46, base)
        cr.curve_to(cx - p * 0.5, base + (tip - base) * 0.55, cx - p * 0.15, base + (tip - base) * 0.85, cx, tip)
        cr.curve_to(cx + p * 0.15, base + (tip - base) * 0.85, cx + p * 0.5, base + (tip - base) * 0.55, cx + p * 0.46, base)
        cr.close_path()
        cr.fill()
    repeat_x(n, one)
    leaves = dome(c.array(), h * 0.3) * h * 0.34
    t = Canvas()

    def tongue(x, p):
        t.cr.save()
        t.cr.translate(x, (y0 + y1) / 2)
        t.cr.scale(p * 0.07, h * 0.36)
        t.cr.arc(0, 0, 1, 0, 2 * math.pi)
        t.cr.restore()
        t.cr.fill()
    repeat_x(n, tongue)
    rib = Canvas()
    rib.cr.set_line_width(max(1.2, p_w(n) * 0.04))

    def ribs(x, p):
        cx = x + p / 2
        rib.cr.move_to(cx, base + (tip - base) * 0.1)
        rib.cr.line_to(cx, tip - (tip - base) * 0.12)
        rib.cr.stroke()
    repeat_x(n, ribs)
    return leaves + dome(t.array(), h * 0.15) * h * 0.22 - soften(rib.array(), 0.7) * h * 0.08


def p_w(n):
    return W / n


def pearls(v0, v1, n):
    y0, y1 = zone(v0, v1)
    c = Canvas()
    r = (y1 - y0) * 0.45

    def one(x, p):
        c.cr.arc(x + p / 2, (y0 + y1) / 2, r, 0, 2 * math.pi)
        c.cr.fill()
    repeat_x(n, one)
    return dome(c.array(), r) * r * 0.9


def egg_and_dart(v0, v1, n):
    y0, y1 = zone(v0, v1)
    h = y1 - y0
    c = Canvas()
    shell = Canvas()

    def one(x, p):
        cx = x + p / 2
        c.cr.save(); c.cr.translate(cx, y0 + h * 0.52); c.cr.scale(p * 0.3, h * 0.38); c.cr.arc(0, 0, 1, 0, 2 * math.pi); c.cr.restore(); c.cr.fill()
        # dart
        c.cr.move_to(x, y0 + h * 0.05); c.cr.line_to(x + p * 0.07, y0 + h * 0.55); c.cr.line_to(x, y1 - h * 0.02); c.cr.line_to(x - p * 0.07, y0 + h * 0.55); c.cr.close_path(); c.cr.fill()
        shell.cr.save(); shell.cr.translate(cx, y0 + h * 0.5); shell.cr.scale(p * 0.43, h * 0.5); shell.cr.arc(0, 0, 1, 0, 2 * math.pi); shell.cr.restore(); shell.cr.fill()
    repeat_x(n, one)
    rim = dome(shell.array(), h * 0.08) * h * 0.18
    return np.maximum(rim, dome(c.array(), h * 0.3) * h * 0.36)


def flutes(v0, v1, n, depth):
    """Fine reeding/fluting running across a hollow, as in a fluted cove."""
    y0, y1 = zone(v0, v1)
    u = np.arange(S, dtype=np.float32)
    v = np.arange(W, dtype=np.float32)[:, None]
    p = W / n
    wave = 0.5 - 0.5 * np.cos(2 * np.pi * u / p)          # 0 at the ridge, 1 in the flute
    fade = np.clip(np.minimum(v - y0, y1 - v) / ((y1 - y0) * 0.12), 0, 1)
    return -(wave[None, :] ** 0.7) * depth * fade


def laurel(v0, v1, n):
    """Bound laurel leaves with berries, all leaning one way."""
    y0, y1 = zone(v0, v1)
    h = y1 - y0
    mid = (y0 + y1) / 2
    c = Canvas()

    def one(x, p):
        for sgn in (-1, 1):
            c.cr.save()
            c.cr.translate(x + p * 0.5, mid + sgn * h * 0.18)
            c.cr.rotate(-sgn * 0.55)
            c.cr.scale(p * 0.55, h * 0.17)
            c.cr.arc(0, 0, 1, 0, 2 * math.pi)
            c.cr.restore()
            c.cr.fill()
        c.cr.arc(x + p * 0.05, mid, h * 0.1, 0, 2 * math.pi)
        c.cr.fill()
    repeat_x(n, one)
    rib = Canvas()
    rib.cr.set_line_width(max(1.0, h * 0.03))

    def ribs(x, p):
        for sgn in (-1, 1):
            rib.cr.move_to(x + p * 0.05, mid + sgn * h * 0.02)
            rib.cr.line_to(x + p * 0.95, mid + sgn * h * 0.34)
            rib.cr.stroke()
    repeat_x(n, ribs)
    return dome(c.array(), h * 0.12) * h * 0.3 - soften(rib.array(), 0.6) * h * 0.05


def ribbon(v0, v1, n):
    """Ribbon wound round a rod."""
    y0, y1 = zone(v0, v1)
    h = y1 - y0
    c = Canvas()

    def one(x, p):
        c.cr.move_to(x, y1); c.cr.line_to(x + p * 0.45, y0); c.cr.line_to(x + p * 0.8, y0); c.cr.line_to(x + p * 0.35, y1); c.cr.close_path(); c.cr.fill()
    repeat_x(n, one)
    return dome(c.array(), h * 0.25) * h * 0.3


def sanded(v0, v1, amount):
    """Gritty, sand-textured flat (sand was mixed into the gesso to make the gold sparkle)."""
    y0, y1 = (int(round(a)) for a in zone(v0, v1))
    tile = rng.random((W, W)).astype(np.float32)
    tile = cv2.GaussianBlur(np.tile(tile, (1, 3)), (0, 0), 0.7)[:, W : 2 * W]   # blur without a seam
    full = np.tile(tile, (1, 3))
    out = np.zeros((W, S), np.float32)
    out[y0:y1] = (full[y0:y1] - 0.5) * amount
    return out


# ---------------------------------------------------------------- corners
def corner_cartouche(size, kind="acanthus", at=0.36):
    """A raised ornament over the top-left mitre, in a W x W tile."""
    c = Canvas(W, W)
    cr = c.cr
    cx = cy = W * at
    if kind == "acanthus":
        # leaves radiating out along the mitre and back along both rails
        for ang, ln, wd in ((225, 1.0, 0.34), (195, 0.85, 0.28), (255, 0.85, 0.28), (165, 0.6, 0.24), (285, 0.6, 0.24), (45, 0.55, 0.3), (15, 0.45, 0.2), (75, 0.45, 0.2)):
            a = math.radians(ang)
            cr.save()
            cr.translate(cx + math.cos(a) * size * ln * 0.5, cy + math.sin(a) * size * ln * 0.5)
            cr.rotate(a)
            cr.scale(size * ln * 0.55, size * wd * 0.5)
            cr.arc(0, 0, 1, 0, 2 * math.pi)
            cr.restore()
            cr.fill()
        boss = Canvas(W, W)
        boss.cr.arc(cx, cy, size * 0.26, 0, 2 * math.pi)
        boss.cr.fill()
        return dome(c.array(), size * 0.2) * size * 0.32 + dome(boss.array(), size * 0.25) * size * 0.25
    if kind == "shell":
        for k in range(9):
            a = math.radians(225 + (k - 4) * 19)
            cr.move_to(cx, cy)
            cr.line_to(cx + math.cos(a - 0.09) * size, cy + math.sin(a - 0.09) * size)
            cr.arc(cx, cy, size, a - 0.09, a + 0.09)
            cr.close_path()
            cr.fill()
        boss = Canvas(W, W)
        boss.cr.arc(cx + size * 0.05, cy + size * 0.05, size * 0.3, 0, 2 * math.pi)
        boss.cr.fill()
        return dome(c.array(), size * 0.12) * size * 0.25 + dome(boss.array(), size * 0.3) * size * 0.28
    if kind == "clasp":
        cr.save(); cr.translate(cx, cy); cr.rotate(math.radians(45)); cr.scale(size * 0.25, size * 0.6); cr.arc(0, 0, 1, 0, 2 * math.pi); cr.restore(); cr.fill()
        return dome(c.array(), size * 0.2) * size * 0.3
    return np.zeros((W, W), np.float32)


# ---------------------------------------------------------------- assembly and lighting
def mitre(rail):
    """Wrap a horizontal rail (W x S) round the square: top, right, bottom, left."""
    y, x = np.mgrid[0:S, 0:S]
    d = np.stack([y, S - 1 - x, S - 1 - y, x])          # distance in from each edge
    side = np.argmin(d, axis=0)
    depth = np.min(d, axis=0)
    along = np.choose(side, [x, y, S - 1 - x, S - 1 - y])
    mask = depth < W
    H = np.full((S, S), np.nan, np.float32)
    H[mask] = rail[depth[mask], along[mask]]
    return H, mask


def light(H, mask, gold, bole, rub=0.5):
    Hf = np.nan_to_num(H, nan=float(np.nanmin(H)))
    gy, gx = np.gradient(cv2.GaussianBlur(Hf, (0, 0), 0.6))
    n = np.dstack([-gx, -gy, np.ones_like(gx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    L = np.array([-0.55, -0.65, 0.75]); L /= np.linalg.norm(L)
    V = np.array([0, 0, 1.0])
    Hh = (L + V); Hh /= np.linalg.norm(Hh)
    diff = np.clip(n @ L, 0, 1)
    spec = np.clip(n @ Hh, 0, 1) ** 28
    sheen = np.clip(n @ Hh, 0, 1) ** 4
    # how far below its surroundings each point is: hollows hold dirt and show the bole
    cav = np.clip((cv2.GaussianBlur(Hf, (0, 0), 5) - Hf) / 6, 0, 1)
    cav2 = np.clip((cv2.GaussianBlur(Hf, (0, 0), 14) - Hf) / 14, 0, 1)
    ao = 1 - 0.55 * cav - 0.35 * cav2
    # worn high points: a little bole shows through where the gold was rubbed
    hi = np.clip((Hf - cv2.GaussianBlur(Hf, (0, 0), 3)) / 3, 0, 1)
    patina = cv2.GaussianBlur(rng.random((S // 8, S // 8)).astype(np.float32), (0, 0), 1.2)
    patina = cv2.resize(patina, (S, S), interpolation=cv2.INTER_CUBIC)
    gold = np.array(gold, np.float32); bole = np.array(bole, np.float32)
    t = np.clip(cav * 0.9 + hi * rub * 0.35, 0, 1)[..., None]
    albedo = gold * (1 - t) + bole * t
    albedo *= (0.9 + 0.2 * patina)[..., None]
    col = albedo * (0.10 + 0.70 * diff[..., None] + 0.42 * sheen[..., None]) * ao[..., None]
    col += np.array([1.0, 0.92, 0.66]) * spec[..., None] * 0.75 * (1 - t)
    col = np.clip(col, 0, 1) ** (1 / 1.15)
    rgba = np.dstack([col, mask.astype(np.float32)])
    return (rgba * 255).astype(np.uint8)


def build(name, prof, ornaments, corner=None, gold=(0.93, 0.70, 0.31), bole=(0.36, 0.16, 0.07), rub=0.5):
    rail = profile(prof)
    for o in ornaments:
        rail += o
    H, mask = mitre(rail)
    if corner is not None:
        base = np.nan_to_num(H[:W, :W], nan=0)
        H[:W, :W] = base + corner
        H[:W, S - W:] = np.nan_to_num(H[:W, S - W:], nan=0) + np.rot90(corner, -1)
        H[S - W:, S - W:] = np.nan_to_num(H[S - W:, S - W:], nan=0) + np.rot90(corner, 2)
        H[S - W:, :W] = np.nan_to_num(H[S - W:, :W], nan=0) + np.rot90(corner, 1)
    rgba = light(H, mask, gold, bole, rub)
    rgba = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA)
    cv2.imwrite(str(OUT / f"{name}.webp"), rgba, [cv2.IMWRITE_WEBP_QUALITY, 88])
    return rgba


FRAMES = {
    # Victorian gilt: the ornate 19th-century frame. Acanthus palmettes and scrolls, a sanded
    # hollow, egg-and-dart, a sanded frieze, pearls and a leaf sight edge; acanthus corners.
    "victorian-gilt": dict(
        prof=[
            (0, 4, "torus", 30, 30),
            (4, 30, "torus", 30, 34),
            (30, 50, "cove", 34, 16),
            (50, 62, "torus", 16, 20),
            (62, 80, "flat", 14, 14),
            (80, 90, "torus", 14, 10),
            (90, 100, "ogee", 10, 0),
        ],
        orn=lambda: [
            acanthus_run(4, 31, 2),
            sanded(32, 49, 1.6),
            egg_and_dart(50, 62, 4),
            sanded(63, 79, 2.0),
            pearls(80, 89, 8),
            leaf_and_tongue(90, 100, 6),
        ],
        corner=lambda: corner_cartouche(W * 0.55, "acanthus", at=0.3),
    ),
    # Fluted gilt: a wide hollow cut with fine flutes, laurel on the outer edge, a sanded
    # flat and a leaf sight edge. Paler, lemony gold.
    "fluted-gilt": dict(
        prof=[
            (0, 3, "torus", 34, 34),
            (3, 18, "torus", 34, 36),
            (18, 62, "cove", 36, 12),
            (62, 69, "torus", 12, 14),
            (69, 85, "flat", 11, 11),
            (85, 100, "ogee", 11, 0),
        ],
        orn=lambda: [
            laurel(4, 17, 4),
            flutes(19, 61, 15, 6),
            pearls(62, 69, 15),
            sanded(70, 84, 1.8),
            leaf_and_tongue(85, 100, 8),
        ],
        corner=lambda: corner_cartouche(W * 0.22, "acanthus", at=0.11),
        gold=(0.95, 0.77, 0.40),
        rub=0.3,
    ),
    # Barbizon gilt: laurel on a rounded outer edge, a deep, smooth burnished hollow, a run of
    # leaves and a sanded flat to the sight edge; shells at the corners. Darker, older gold.
    "barbizon-gilt": dict(
        prof=[
            (0, 5, "torus", 28, 30),
            (5, 24, "torus", 30, 33),
            (24, 58, "cove", 33, 13),
            (58, 77, "torus", 13, 16),
            (77, 90, "flat", 10, 10),
            (90, 100, "torus", 10, 0),
        ],
        orn=lambda: [
            laurel(6, 23, 4),
            acanthus_run(59, 77, 4, lean=-1),
            sanded(78, 89, 2.0),
            pearls(90, 100, 10),
        ],
        corner=lambda: corner_cartouche(W * 0.28, "shell", at=0.15),
        gold=(0.84, 0.61, 0.26),
        rub=0.75,
    ),
}


if __name__ == "__main__":
    only = sys.argv[2:] or list(FRAMES)
    for name in only:
        f = FRAMES[name]
        build(name, f["prof"], f["orn"](), f["corner"](), gold=f.get("gold", (0.93, 0.70, 0.31)), rub=f.get("rub", 0.5))
        print(name, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")
