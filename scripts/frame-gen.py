"""Generate carved museum-frame mouldings as SVG border images.

Each SVG is 300x300: four mitred rails around an empty centre. CSS uses it with
`border-image: url(...) 100 round`, so the 100x100 corners stay as drawn and the
middle 100px of each rail repeats along that side. A rail is drawn once, horizontally
(y=0 outer edge, y=100 sight edge), clipped to its mitre, then rotated to the other sides.
Every repeating pattern has a period that divides 100, so the tiles join seamlessly.
"""
import math
import sys
from pathlib import Path

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "public/frames")
OUT.mkdir(parents=True, exist_ok=True)


def f(n):
    return f"{n:.2f}".rstrip("0").rstrip(".")


class Svg:
    def __init__(self, pal):
        self.pal = pal
        self.defs = []
        self.ids = 0

    def grad(self, stops, x1=0, y1=0, x2=0, y2=1, units="objectBoundingBox"):
        self.ids += 1
        gid = f"g{self.ids}"
        s = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
        self.defs.append(
            f'<linearGradient id="{gid}" gradientUnits="{units}" x1="{f(x1)}" y1="{f(y1)}" x2="{f(x2)}" y2="{f(y2)}">{s}</linearGradient>'
        )
        return f"url(#{gid})"


# ---------- profile pieces: each returns SVG for the full rail length (x 0..300) ----------

def band(svg, y0, y1, kind, tone):
    """A plain run of moulding between y0 and y1. kind: convex | concave | flat."""
    p = svg.pal[tone]
    if kind == "convex":
        g = svg.grad([(0, p[0]), (0.45, p[1]), (1, p[2])], 0, y0, 0, y1, "userSpaceOnUse")
    elif kind == "concave":
        g = svg.grad([(0, p[2]), (0.6, p[1]), (1, p[0])], 0, y0, 0, y1, "userSpaceOnUse")
    else:
        g = svg.grad([(0, p[1]), (1, p[1])], 0, y0, 0, y1, "userSpaceOnUse")
    return f'<rect x="0" y="{f(y0)}" width="300" height="{f(y1 - y0)}" fill="{g}"/>'


def line(svg, y, w, color, op=1):
    return f'<rect x="0" y="{f(y - w / 2)}" width="300" height="{f(w)}" fill="{color}" opacity="{op}"/>'


def relief(svg, shape, tone, light=True):
    """A carved shape: dark shadow copy, then the lit shape on top."""
    p = svg.pal[tone]
    sh = svg.pal["shadow"]
    g = svg.grad([(0, p[0]), (0.5, p[1]), (1, p[2])], 0, 0, 0.6, 1) if light else svg.grad([(0, p[1]), (1, p[2])])
    return (
        f'<g transform="translate(0.9 1.4)" fill="{sh}" opacity="0.75">{shape}</g>'
        f'<g fill="{g}">{shape}</g>'
    )


def repeat(n, fn):
    """Lay a motif every 100/n across the rail (x 0..300)."""
    period = 100 / n
    return "".join(fn(i * period, period) for i in range(3 * n + 1))


def pearls(svg, y0, y1, n, tone):
    r = (y1 - y0) / 2 * 0.86
    cy = (y0 + y1) / 2

    def one(x, p):
        cx = x + p / 2
        hl = svg.pal[tone][0]
        return relief(svg, f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}"/>', tone) + (
            f'<circle cx="{f(cx - r * 0.35)}" cy="{f(cy - r * 0.38)}" r="{f(r * 0.28)}" fill="{hl}" opacity="0.7"/>'
        )

    return repeat(n, one)


def egg_and_dart(svg, y0, y1, n, tone):
    h = y1 - y0

    def one(x, p):
        cx = x + p / 2
        # shell around the egg
        shell = (
            f'<path d="M{f(cx - p * 0.42)} {f(y0 + h * 0.08)} Q{f(cx)} {f(y0 - h * 0.05)} {f(cx + p * 0.42)} {f(y0 + h * 0.08)} '
            f'L{f(cx + p * 0.40)} {f(y0 + h * 0.45)} Q{f(cx + p * 0.38)} {f(y1 - h * 0.02)} {f(cx)} {f(y1 - h * 0.02)} '
            f'Q{f(cx - p * 0.38)} {f(y1 - h * 0.02)} {f(cx - p * 0.40)} {f(y0 + h * 0.45)} Z"/>'
        )
        egg = f'<ellipse cx="{f(cx)}" cy="{f(y0 + h * 0.52)}" rx="{f(p * 0.29)}" ry="{f(h * 0.36)}"/>'
        dart = (
            f'<path d="M{f(x)} {f(y0 + h * 0.06)} L{f(x + p * 0.07)} {f(y0 + h * 0.55)} L{f(x)} {f(y1)} '
            f'L{f(x - p * 0.07)} {f(y0 + h * 0.55)} Z"/>'
        )
        return (
            f'<g fill="{svg.pal["shadow"]}" opacity="0.85">{shell}</g>'
            + relief(svg, egg, tone)
            + relief(svg, dart, tone)
        )

    return repeat(n, one)


def leaf_and_dart(svg, y0, y1, n, tone):
    """Water leaves: broad pointed leaves with a raised rib, darts between."""
    h = y1 - y0

    def one(x, p):
        cx = x + p / 2
        leaf = (
            f'<path d="M{f(cx)} {f(y1 - h * 0.02)} C{f(cx - p * 0.62)} {f(y1 - h * 0.25)} {f(cx - p * 0.5)} {f(y0 + h * 0.15)} '
            f'{f(cx)} {f(y0 + h * 0.02)} C{f(cx + p * 0.5)} {f(y0 + h * 0.15)} {f(cx + p * 0.62)} {f(y1 - h * 0.25)} {f(cx)} {f(y1 - h * 0.02)} Z"/>'
        )
        rib = f'<path d="M{f(cx - p * 0.045)} {f(y1 - h * 0.08)} L{f(cx)} {f(y0 + h * 0.12)} L{f(cx + p * 0.045)} {f(y1 - h * 0.08)} Z"/>'
        dart = f'<path d="M{f(x)} {f(y1)} L{f(x - p * 0.08)} {f(y0 + h * 0.5)} L{f(x)} {f(y0 + h * 0.25)} L{f(x + p * 0.08)} {f(y0 + h * 0.5)} Z"/>'
        hl = svg.pal[tone][0]
        return (
            relief(svg, leaf, tone)
            + f'<g fill="{svg.pal["shadow"]}" opacity="0.55">{rib}</g>'
            + f'<g fill="{hl}" opacity="0.5" transform="translate(-0.6 -0.6)">{rib}</g>'
            + relief(svg, dart, tone)
        )

    return repeat(n, one)


def acanthus(svg, y0, y1, n, tone):
    """A rolling run of acanthus leaves, each curling over the next."""
    h = y1 - y0

    def one(x, p):
        a = x
        lobes = (
            f'<path d="M{f(a)} {f(y1 - h * 0.05)} '
            f'C{f(a + p * 0.15)} {f(y0 + h * 0.2)} {f(a + p * 0.55)} {f(y0 - h * 0.02)} {f(a + p * 0.82)} {f(y0 + h * 0.18)} '
            f'C{f(a + p * 0.98)} {f(y0 + h * 0.3)} {f(a + p * 0.92)} {f(y0 + h * 0.55)} {f(a + p * 0.74)} {f(y0 + h * 0.5)} '
            f'C{f(a + p * 0.86)} {f(y0 + h * 0.4)} {f(a + p * 0.78)} {f(y0 + h * 0.25)} {f(a + p * 0.62)} {f(y0 + h * 0.3)} '
            f'C{f(a + p * 0.7)} {f(y0 + h * 0.5)} {f(a + p * 0.82)} {f(y0 + h * 0.75)} {f(a + p * 1.02)} {f(y1 - h * 0.05)} Z"/>'
        )
        vein = (
            f'<path d="M{f(a + p * 0.1)} {f(y1 - h * 0.1)} C{f(a + p * 0.25)} {f(y0 + h * 0.4)} {f(a + p * 0.5)} {f(y0 + h * 0.2)} '
            f'{f(a + p * 0.7)} {f(y0 + h * 0.22)}" fill="none" stroke-width="{f(max(0.6, h * 0.06))}" stroke-linecap="round"/>'
        )
        hl = svg.pal[tone][0]
        return (
            relief(svg, lobes, tone)
            + f'<g stroke="{svg.pal["shadow"]}" opacity="0.65">{vein}</g>'
            + f'<g stroke="{hl}" opacity="0.55" transform="translate(-0.5 -0.7)">{vein}</g>'
        )

    return repeat(n, one)


def ribbon_and_stick(svg, y0, y1, n, tone):
    h = y1 - y0

    def one(x, p):
        rib = (
            f'<path d="M{f(x + p * 0.05)} {f(y1)} L{f(x + p * 0.45)} {f(y0)} L{f(x + p * 0.75)} {f(y0)} L{f(x + p * 0.35)} {f(y1)} Z"/>'
        )
        stick = f'<rect x="{f(x + p * 0.55)}" y="{f(y0 + h * 0.3)}" width="{f(p * 0.5)}" height="{f(h * 0.4)}" rx="{f(h * 0.2)}"/>'
        return relief(svg, stick, tone) + relief(svg, rib, tone)

    return repeat(n, one)


def rosettes(svg, y0, y1, n, tone, pearl_tone=None):
    """Florentine run: carved flowers with a pearl between each."""
    h = y1 - y0
    cy = (y0 + y1) / 2
    R = h * 0.46

    def one(x, p):
        cx = x + p / 2
        petals = ""
        for k in range(8):
            ang = k * math.pi / 4
            px, py = cx + math.cos(ang) * R * 0.55, cy + math.sin(ang) * R * 0.55
            petals += f'<ellipse cx="{f(px)}" cy="{f(py)}" rx="{f(R * 0.42)}" ry="{f(R * 0.24)}" transform="rotate({f(math.degrees(ang))} {f(px)} {f(py)})"/>'
        centre = f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(R * 0.3)}"/>'
        pearl = f'<circle cx="{f(x)}" cy="{f(cy)}" r="{f(h * 0.14)}"/>'
        return relief(svg, petals, tone) + relief(svg, centre, tone) + relief(svg, pearl, pearl_tone or tone)

    return repeat(n, one)


def guilloche(svg, y0, y1, n, tone):
    """Interlaced circles, as carved in oak."""
    h = y1 - y0
    cy = (y0 + y1) / 2
    r = h * 0.42

    def one(x, p):
        cx = x + p / 2
        ring = (
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="none" stroke-width="{f(h * 0.16)}"/>'
        )
        dot = f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(h * 0.13)}"/>'
        sh = svg.pal["shadow"]
        hl = svg.pal[tone][0]
        return (
            f'<g stroke="{sh}" opacity="0.85" transform="translate(0.8 1.2)">{ring}</g>'
            f'<g stroke="{svg.pal[tone][1]}">{ring}</g>'
            f'<g stroke="{hl}" opacity="0.4" transform="translate(-0.4 -0.6)">{ring}</g>'
            + relief(svg, dot, tone)
        )

    return repeat(n, one)


def gadroons(svg, y0, y1, n, tone):
    """Slanted, twisting flutes (Dutch ripple and gadrooned mouldings)."""
    h = y1 - y0

    def one(x, p):
        lobe = (
            f'<path d="M{f(x)} {f(y1)} C{f(x + p * 0.1)} {f(y0 + h * 0.4)} {f(x + p * 0.5)} {f(y0)} {f(x + p * 0.95)} {f(y0)} '
            f'C{f(x + p * 1.05)} {f(y0 + h * 0.3)} {f(x + p * 0.85)} {f(y1)} {f(x + p * 0.55)} {f(y1)} Z"/>'
        )
        return relief(svg, lobe, tone)

    return repeat(n, one)


def stipple(svg, y0, y1, tone, density=7):
    """Sanded/punched ground on a flat frieze."""
    out = []
    p = svg.pal[tone]
    step = 100 / (density * 2)
    i = 0
    y = y0 + step / 2
    while y < y1:
        x = (step / 2 if i % 2 else 0)
        while x < 300:
            out.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(step * 0.18)}"/>')
            x += step
        y += step * 0.9
        i += 1
    return f'<g fill="{p[2]}" opacity="0.55">{"".join(out)}</g>'


# ---------- frames ----------

def corner_ornament(svg, c, size, tone, style):
    """Ornament covering the mitre at the top-left corner (centred on the diagonal at depth c)."""
    if style == "shell":
        parts = ""
        for k in range(7):
            ang = math.radians(-135 + (k - 3) * 22)
            ex, ey = c + math.cos(ang) * size, c + math.sin(ang) * size
            parts += f'<path d="M{f(c)} {f(c)} L{f(ex + math.cos(ang + 1.57) * size * 0.16)} {f(ey + math.sin(ang + 1.57) * size * 0.16)} Q{f(ex + math.cos(ang) * size * 0.25)} {f(ey + math.sin(ang) * size * 0.25)} {f(ex - math.cos(ang + 1.57) * size * 0.16)} {f(ey - math.sin(ang + 1.57) * size * 0.16)} Z"/>'
        boss = f'<circle cx="{f(c + size * 0.08)}" cy="{f(c + size * 0.08)}" r="{f(size * 0.3)}"/>'
        return relief(svg, parts, tone) + relief(svg, boss, tone)
    if style == "rosette":
        petals = ""
        for k in range(8):
            ang = k * math.pi / 4 + math.pi / 8
            px, py = c + math.cos(ang) * size * 0.5, c + math.sin(ang) * size * 0.5
            petals += f'<ellipse cx="{f(px)}" cy="{f(py)}" rx="{f(size * 0.42)}" ry="{f(size * 0.22)}" transform="rotate({f(math.degrees(ang))} {f(px)} {f(py)})"/>'
        return relief(svg, petals, tone) + relief(svg, f'<circle cx="{f(c)}" cy="{f(c)}" r="{f(size * 0.3)}"/>', tone)
    if style == "block":
        sq = f'<rect x="{f(c - size)}" y="{f(c - size)}" width="{f(size * 2)}" height="{f(size * 2)}" rx="{f(size * 0.15)}"/>'
        dot = f'<circle cx="{f(c)}" cy="{f(c)}" r="{f(size * 0.55)}"/>'
        return relief(svg, sq, tone) + relief(svg, dot, tone)
    return ""


def build(name, pal, layers, corner=None):
    svg = Svg(pal)
    rail = "".join(layer(svg) for layer in layers)
    lighting = (
        '<polygon points="0,0 300,0 200,100 100,100" fill="#fff" opacity="0.10"/>'
        '<polygon points="0,0 100,100 100,200 0,300" fill="#fff" opacity="0.03"/>'
        '<polygon points="300,0 300,300 200,200 200,100" fill="#000" opacity="0.14"/>'
        '<polygon points="0,300 100,200 200,200 300,300" fill="#000" opacity="0.26"/>'
    )
    corner_svg = corner_ornament(svg, *corner) if corner else ""
    sides = "".join(
        f'<g transform="rotate({a} 150 150)"><g clip-path="url(#mitre)">{rail}</g>'
        # dark line along the mitre joint
        f'<line x1="0" y1="0" x2="100" y2="100" stroke="{pal["shadow"]}" stroke-width="0.8" opacity="0.6"/>'
        f'{corner_svg}</g>'
        for a in (0, 90, 180, 270)
    )
    doc = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">'
        f'<defs><clipPath id="mitre"><polygon points="0,0 300,0 200,100 100,100"/></clipPath>{"".join(svg.defs)}</defs>'
        f"{sides}{lighting}</svg>"
    )
    (OUT / f"{name}.svg").write_text(doc)
    return len(doc)


GOLD = {
    "gold": ("#f4dc96", "#b98f43", "#5e4318"),
    "golddark": ("#c9a25a", "#86652c", "#3f2c0e"),
    "shadow": "#1e1405",
}

frames = {
    # Carved gold: Louis XIV style, acanthus run, pearls on the sight edge, shell corners
    "carved-gold": (
        GOLD,
        [
            lambda s: band(s, 0, 7, "convex", "gold"),
            lambda s: band(s, 7, 13, "concave", "golddark"),
            lambda s: band(s, 13, 56, "convex", "golddark"),
            lambda s: acanthus(s, 15, 55, 2, "gold"),
            lambda s: band(s, 56, 63, "concave", "golddark"),
            lambda s: band(s, 63, 80, "flat", "golddark"),
            lambda s: stipple(s, 64, 79, "golddark"),
            lambda s: line(s, 80.5, 1.2, "#2a1c07", 0.8),
            lambda s: band(s, 81, 96, "concave", "golddark"),
            lambda s: pearls(s, 82, 95, 6, "gold"),
            lambda s: band(s, 96, 100, "convex", "golddark"),
        ],
        (35, 30, "gold", "shell"),
    ),
    # Black and gold: ebonised Dutch moulding, gilt egg-and-dart and beads
    "black-gold": (
        {
            "gold": ("#f2d58e", "#b28a3e", "#5a4015"),
            "black": ("#4a423b", "#1a1614", "#060505"),
            "shadow": "#000000",
        },
        [
            lambda s: band(s, 0, 6, "convex", "gold"),
            lambda s: band(s, 6, 40, "convex", "black"),
            lambda s: gadroons(s, 9, 37, 5, "black"),
            lambda s: band(s, 40, 46, "concave", "black"),
            lambda s: line(s, 46.5, 1.6, "#b28a3e", 0.9),
            lambda s: band(s, 47, 74, "flat", "black"),
            lambda s: band(s, 74, 94, "concave", "black"),
            lambda s: egg_and_dart(s, 75, 94, 4, "gold"),
            lambda s: band(s, 94, 100, "convex", "gold"),
        ],
        (23, 14, "gold", "rosette"),
    ),
    # Old silver: cool, tarnished silver leaf, leaf-and-dart and ribbon-and-stick
    "old-silver": (
        {
            "silver": ("#f4f4ef", "#a6a8a3", "#4f514d"),
            "silverdark": ("#bdbfba", "#7b7d79", "#2f302d"),
            "shadow": "#141513",
        },
        [
            lambda s: band(s, 0, 7, "convex", "silver"),
            lambda s: band(s, 7, 14, "concave", "silverdark"),
            lambda s: band(s, 14, 50, "convex", "silverdark"),
            lambda s: leaf_and_dart(s, 15, 49, 3, "silver"),
            lambda s: band(s, 50, 58, "concave", "silverdark"),
            lambda s: band(s, 58, 76, "flat", "silverdark"),
            lambda s: stipple(s, 59, 75, "silverdark"),
            lambda s: band(s, 76, 95, "convex", "silverdark"),
            lambda s: ribbon_and_stick(s, 78, 93, 5, "silver"),
            lambda s: band(s, 95, 100, "convex", "silver"),
        ],
        (32, 22, "silver", "rosette"),
    ),
    # Venetian red: oxblood lacquer with worn gilt carving
    "venetian-red": (
        {
            "gold": ("#eed08a", "#ad853b", "#5a3f14"),
            "red": ("#a3412d", "#6a1c14", "#2c0806"),
            "shadow": "#170403",
        },
        [
            lambda s: band(s, 0, 7, "convex", "gold"),
            lambda s: band(s, 7, 58, "concave", "red"),
            lambda s: leaf_and_dart(s, 18, 50, 3, "gold"),
            lambda s: band(s, 58, 64, "convex", "gold"),
            lambda s: band(s, 64, 84, "flat", "red"),
            lambda s: band(s, 84, 96, "concave", "red"),
            lambda s: pearls(s, 85, 95, 8, "gold"),
            lambda s: band(s, 96, 100, "convex", "gold"),
        ],
        (32, 22, "gold", "shell"),
    ),
    # Florentine green: deep green with gilt rosettes, Renaissance style
    "florentine-green": (
        {
            "gold": ("#efd28c", "#a9833a", "#563c13"),
            "green": ("#46705a", "#1f3b2e", "#0a1610"),
            "shadow": "#030805",
        },
        [
            lambda s: band(s, 0, 8, "convex", "gold"),
            lambda s: band(s, 8, 14, "concave", "green"),
            lambda s: band(s, 14, 58, "flat", "green"),
            lambda s: rosettes(s, 18, 54, 2, "gold"),
            lambda s: band(s, 58, 64, "convex", "gold"),
            lambda s: band(s, 64, 88, "concave", "green"),
            lambda s: ribbon_and_stick(s, 70, 86, 5, "gold"),
            lambda s: band(s, 88, 100, "convex", "gold"),
        ],
        (36, 16, "gold", "block"),
    ),
    # Carved oak: dark wood, interlaced circles and beading, no gilding
    "carved-oak": (
        {
            "oak": ("#a77b51", "#5f3f22", "#24150a"),
            "oakdark": ("#7b5634", "#43291a", "#170d06"),
            "shadow": "#0b0603",
        },
        [
            lambda s: band(s, 0, 8, "convex", "oak"),
            lambda s: band(s, 8, 14, "concave", "oakdark"),
            lambda s: band(s, 14, 56, "flat", "oakdark"),
            lambda s: leaf_and_dart(s, 17, 53, 3, "oak"),
            lambda s: band(s, 56, 63, "convex", "oak"),
            lambda s: band(s, 63, 86, "concave", "oakdark"),
            lambda s: pearls(s, 87, 97, 8, "oak"),
            lambda s: band(s, 97, 100, "convex", "oakdark"),
        ],
        (35, 15, "oak", "block"),
    ),
}

for name, (pal, layers, corner) in frames.items():
    size = build(name, pal, layers, corner)
    print(name, size)
