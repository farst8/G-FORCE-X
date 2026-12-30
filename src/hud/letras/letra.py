"""Letra propia del juego, «G-Force»: trazo geométrico, esquinas en chaflán y remates cortados al bies. Se dibuja aquí entera, sin partir de otra letra."""
import sys, unicodedata
from shapely.geometry import LineString, Polygon, MultiPolygon, box
from shapely.ops import unary_union
from shapely.affinity import scale, translate, skew
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

CAP, X, DESC, ASC = 700, 530, -175, 740
SLOPE = 0.32  # bies de los remates horizontales

class Pen:
    def __init__(s, t):
        s.t = t; s.h = t * (0.90 if t < 110 else 0.80); s.parts = []; s.cuts = []
    def line(s, pts, closed=False, t=None, cap='flat'):
        k = s.h / s.t; t = t or s.t
        pts = [(x, y / k) for x, y in pts]
        if closed: g = LineString(pts + [pts[0], pts[1]]).buffer(t / 2, cap_style=cap, join_style='mitre', mitre_limit=3)
        else: g = LineString(pts).buffer(t / 2, cap_style=cap, join_style='mitre', mitre_limit=3)
        s.parts.append(scale(g, 1, k, origin=(0, 0))); return s
    def poly(s, pts):
        q = Polygon(pts); s.parts.append(q if q.is_valid else q.buffer(0)); return s
    def cut(s, pts): s.cuts.append(Polygon(pts)); return s
    def shape(s):
        g = unary_union(s.parts)
        for c in s.cuts: g = g.difference(c)
        return g

def ring(l, b, r, t, tl=0, tr=0, br=0, bl=0):
    p = []
    p += [(l, t - tl), (l + tl, t)] if tl else [(l, t)]
    p += [(r - tr, t), (r, t - tr)] if tr else [(r, t)]
    p += [(r, b + br), (r - br, b)] if br else [(r, b)]
    p += [(l + bl, b), (l, b + bl)] if bl else [(l, b)]
    return p

def glyphs(t):
    G = {}
    W = 560 + (t - 100) * 0.55      # caja de las mayúsculas
    w = 480 + (t - 100) * 0.6       # y de las minúsculas
    A, a = 150, 122                 # chaflán grande
    B, b_ = 62, 54                  # y pequeño
    def new(ch, width, f, sb=(58, 58)):
        p = Pen(t); f(p, width); G[ch] = (p.shape(), width, sb)
    H = Pen(t).h
    def fr(wd, top, bot=0): return t / 2, wd - t / 2, bot + H / 2, top - H / 2   # l r b t
    def bar(p, x0, x1, y, lc=0, rc=0):
        """Barra horizontal con los extremos al bies."""
        d = H * SLOPE
        p.poly([(x0 + (d if lc < 0 else 0), y - H / 2), (x1 - (d if rc > 0 else 0), y - H / 2), (x1 - (d if rc < 0 else 0), y + H / 2), (x0 + (d if lc > 0 else 0), y + H / 2)])
    round_side = (62, 62); straight = (72, 72)
    def O(p, wd, top=CAP):
        l, r, b, u = fr(wd, top); p.line(ring(l, b, r, u, A, B, A, B), True)
    new('O', W + 20, O, (50, 50))
    def Q(p, wd): O(p, wd); p.poly([(wd * .50, 205), (wd * .50 + t * 1.05, 205), (wd + 34, -62), (wd + 34 - t * 1.12, -62)])
    new('Q', W + 20, Q, (50, 50))
    def Cc(p, wd, top=CAP, big=A, small=B, open_=None):
        l, r, b, u = fr(wd, top); e = open_ or top * 0.27
        p.line([(r, u - e + H / 2), (r, u - small), (r - small, u), (l + big, u), (l, u - big), (l, b + small), (l + small, b), (r - big*.8, b), (r, b + big*.8), (r, b + e - H / 2 + 12)])
    new('C', W - 10, Cc, (50, 46))
    def Gg(p, wd):
        l, r, b, u = fr(wd, CAP)
        p.line([(r, u - 150), (r, u - B), (r - B, u), (l + A, u), (l, u - A), (l, b + B), (l + B, b), (r, b), (r, 345)]); bar(p, wd * .52, wd, 345, lc=-1)
    new('G', W + 6, Gg, (50, 62))
    def D(p, wd): l, r, b, u = fr(wd, CAP); p.line(ring(l, b, r, u, 0, B, A, 0), True)
    new('D', W + 6, D, (72, 50))
    def Bb(p, wd):
        l, r, b, u = fr(wd, CAP); m = 368
        p.line(ring(l, m, r - 26, u, 0, B, B, 0), True); p.line(ring(l, b, r, m, 0, B, A * .8, 0), True)
    new('B', W, Bb, (72, 50))
    def Pp(p, wd): l, r, b, u = fr(wd, CAP); p.line(ring(l, 268, r, u, 0, B, A * .85, 0), True); p.line([(l, 0), (l, 400)])
    new('P', W - 12, Pp, (72, 40))
    def R(p, wd):
        l, r, b, u = fr(wd, CAP); p.line(ring(l, 290, r, u, 0, B, B * 1.3, 0), True); p.line([(l, 0), (l, 400)])
        p.poly([(wd * .40, 310), (wd * .40 + t * 1.22, 310), (wd + 18, 0), (wd + 18 - t * 1.24, 0)])
    new('R', W, R, (72, 38))
    def E(p, wd):
        l, r, b, u = fr(wd, CAP); p.line([(l, 0), (l, CAP)])
        bar(p, l, wd, u, rc=1); bar(p, l, wd - 46, 358, rc=1); bar(p, l, wd, b, rc=-1)
    new('E', W - 58, E, (72, 40))
    def F(p, wd): l, r, b, u = fr(wd, CAP); p.line([(l, 0), (l, CAP)]); bar(p, l, wd, u, rc=1); bar(p, l, wd - 46, 345, rc=1)
    new('F', W - 70, F, (72, 26))
    def Hh(p, wd): l, r, b, u = fr(wd, CAP); p.line([(l, 0), (l, CAP)]); p.line([(r, 0), (r, CAP)]); bar(p, l, r, 358)
    new('H', W + 12, Hh, straight)
    new('I', t, lambda p, wd: p.line([(wd / 2, 0), (wd / 2, CAP)]), straight)
    def J(p, wd): l, r, b, u = fr(wd, CAP); p.line([(r, CAP), (r, b + A * .8), (r - A * .8, b), (l + B, b), (l, b + B), (l, 205)])
    new('J', W - 70, J, (34, 68))
    def K(p, wd):
        p.line([(t / 2, 0), (t / 2, CAP)]); s = t * 1.27
        p.poly([(t * .8, 300), (wd - s, CAP), (wd, CAP), (t * .8, 300 - 0 - s * 400 / (wd - s - t * .8) + 0)])
        p.poly([(wd * .36, 372), (wd * .36 + s * .55, 470), (wd + 18, 0), (wd + 18 - s, 0)])
    new('K', W + 10, K, (72, 26))
    def L(p, wd): p.line([(t / 2, 0), (t / 2, CAP)]); bar(p, t / 2, wd, H / 2, rc=-1)
    new('L', W - 78, L, (72, 24))
    def M(p, wd):
        l, r, b, u = fr(wd, CAP); p.line([(l, 0), (l, CAP)]); p.line([(r, 0), (r, CAP)]); c = wd / 2; s = t * 1.28
        p.poly([(0, CAP), (s, CAP), (c, 385), (wd - s, CAP), (wd, CAP), (c + t * .33, 180), (c - t * .33, 180)])
    new('M', W + 130, M, straight)
    def N(p, wd):
        l, r, b, u = fr(wd, CAP); p.line([(l, 0), (l, CAP)]); p.line([(r, 0), (r, CAP)]); s = t * 1.22
        p.poly([(0, CAP), (s, CAP), (wd, 0), (wd - s, 0)])
    new('N', W + 26, N, straight)
    def S(p, wd, top=CAP, big=A, small=B, m=None):
        l, r, b, u = fr(wd, top); m = m or top * .51; e = top * .235
        big, small = min(big, (u - m) * .62), min(small, (u - m) * .36)
        p.line([(r, u - e + H / 2), (r, u - small), (r - small, u), (l + big, u), (l, u - big), (l, m + small), (l + small, m), (r - small, m), (r, m - small), (r, b + big), (r - big, b), (l + small, b), (l, b + small), (l, b + e - H / 2)])
    new('S', W - 14, S, (46, 46))
    def T(p, wd): p.line([(wd / 2, 0), (wd / 2, CAP)]); bar(p, 0, wd, CAP - H / 2, lc=-1, rc=1)
    new('T', W - 10, T, (24, 24))
    def U(p, wd): l, r, b, u = fr(wd, CAP); p.line([(l, CAP), (l, b + B), (l + B, b), (r - A, b), (r, b + A), (r, CAP)])
    new('U', W + 14, U, (68, 68))
    def V(p, wd, top=CAP):
        s = t * 1.16; c = wd / 2; f = t * .50
        n = top * (f * 2 / (c - s + f)) if False else t * 1.18 * top / CAP * 1.25
        p.poly([(0, top), (s, top), (c, n), (wd - s, top), (wd, top), (c + f, 0), (c - f, 0)])
    new('V', W + 44, V, (18, 18))
    def Aa(p, wd):
        s = t * 1.16; c = wd / 2; f = t * .54; n = CAP - t * 1.25 * 1.1
        p.poly([(0, 0), (s, 0), (c, n), (wd - s, 0), (wd, 0), (c + f, CAP), (c - f, CAP)]); y = 205
        k = c * (y / CAP); p.poly([(k + s * .4, y - H / 2), (wd - k - s * .4, y - H / 2), (wd - k - s * .6, y + H / 2), (k + s * .6, y + H / 2)])
    new('A', W + 50, Aa, (18, 18))
    def Ww(p, wd, top=CAP, mid=None):
        s = t * 1.10; f = t * .47; c = wd / 2; q = wd * .27; mid = mid or top * .80; n = t * 1.45 * top / CAP
        p.poly([(0, top), (s, top), (q + 4, n), (c - f * .8, mid), (c + f * .8, mid), (wd - q - 4, n), (wd - s, top), (wd, top), (wd - q + f, 0), (wd - q - f, 0), (c, mid - n * 1.02), (q + f, 0), (q - f, 0)])
    new('W', W + 300, Ww, (20, 20))
    def Xx(p, wd, top=CAP):
        s = t * (1.27 if top == CAP else 1.3)
        p.poly([(0, top), (s, top), (wd, 0), (wd - s, 0)]); p.poly([(wd - s, top), (wd, top), (s, 0), (0, 0)])
    new('X', W + 40, Xx, (18, 18))
    def Y(p, wd):
        s = t * 1.22; c = wd / 2; p.line([(c, 0), (c, 330)])
        p.poly([(0, CAP), (s, CAP), (c, 300 + t * 1.05), (wd - s, CAP), (wd, CAP), (c + t / 2, 290), (c - t / 2, 290)])
    new('Y', W + 34, Y, (12, 12))
    def Z(p, wd, top=CAP):
        s = t * 1.3; bar(p, 0, wd, top - H / 2, lc=-1); bar(p, 0, wd, H / 2, rc=-1)
        p.poly([(wd - s, top - H * .9), (wd, top - H * .9), (s, H * .9), (0, H * .9)])
    new('Z', W - 14, Z, (40, 40))

    # ---- minúsculas
    def o(p, wd): l, r, b, u = fr(wd, X); p.line(ring(l, b, r, u, a, b_, a, b_), True)
    new('o', w, o, (46, 46))
    def stem(p, x, y0, y1): p.line([(x, y0), (x, y1)])
    def bb(p, wd): l, r, b, u = fr(wd, X); p.line(ring(l, b, r, u, 0, b_, a, 0), True); stem(p, l, 0, ASC)
    new('b', w, bb, (62, 46))
    def d(p, wd): l, r, b, u = fr(wd, X); p.line(ring(l, b, r, u, a, 0, 0, b_), True); stem(p, r, 0, ASC)
    new('d', w, d, (46, 62))
    def pp(p, wd): l, r, b, u = fr(wd, X); p.line(ring(l, b, r, u, 0, b_, a, 0), True); stem(p, l, DESC, X)
    new('p', w, pp, (62, 46))
    def q(p, wd): l, r, b, u = fr(wd, X); p.line(ring(l, b, r, u, a, 0, 0, b_), True); stem(p, r, DESC, X)
    new('q', w, q, (46, 62))
    new('c', w - 44, lambda p, wd: Cc(p, wd, X, a, b_, 150 + H * .1), (46, 36))
    def e(p, wd):
        l, r, b, u = fr(wd, X); m = X * .475
        p.line([(l, m), (r, m), (r, u - b_), (r - b_, u), (l + a, u), (l, u - a), (l, b + b_), (l + b_, b), (r - 6, b)]); p.poly([(r - 12, 0), (wd - 34, 0), (wd - 8, H), (r - 12, H)])
    new('e', w, e, (46, 44))
    def aa(p, wd):
        l, r, b, u = fr(wd, X); m = X * .575
        p.line(ring(l, b, r, m - 0, b_, 0, 0, b_), True); p.line([(l + 16, u), (r - b_, u), (r, u - b_), (r, 0)]); p.poly([(l - t * .5 + 34 , X - H), (l + 60, X - H), (l + 60, X), (l - t * .5 + 34 + H * SLOPE, X)])
    new('a', w - 16, aa, (42, 60))
    def n(p, wd): l, r, b, u = fr(wd, X); stem(p, l, 0, X); p.line([(l, u), (r - a * .8, u), (r, u - a * .8), (r, 0)])
    new('n', w - 6, n, (62, 58))
    def h(p, wd): n(p, wd); stem(p, t / 2, 0, ASC)
    new('h', w - 6, h, (62, 58))
    def m(p, wd):
        l, r, b, u = fr(wd, X); stem(p, l, 0, X); stem(p, wd / 2, 0, u); p.line([(l, u), (r - a * .7, u), (r, u - a * .7), (r, 0)])
    new('m', w + 238 + (t - 100) * .5, m, (62, 58))
    def rr(p, wd): stem(p, t / 2, 0, X); bar(p, t / 2, wd, X - H / 2, rc=1)
    new('r', 296 + (t - 100) * .5, rr, (62, 20))
    def uu(p, wd): l, r, b, u = fr(wd, X); stem(p, r, 0, X); p.line([(l, X), (l, b + a * .8), (l + a * .8, b), (r, b)])
    new('u', w - 6, uu, (58, 62))
    def i(p, wd): stem(p, wd / 2, 0, X); dot(p, wd / 2, ASC - t * .47)
    def dot(p, x, y, k=.56): p.poly([(x - t * k, y - t * .47), (x + t * k - 10, y - t * .47), (x + t * k, y + t * .47), (x - t * k + 10, y + t * .47)])
    new('i', t, i, (62, 62)); new('ı', t, lambda p, wd: stem(p, wd / 2, 0, X), (62, 62))
    def j(p, wd): p.line([(wd - t / 2, X), (wd - t / 2, DESC + H / 2), (0, DESC + H / 2)]); dot(p, wd - t / 2, ASC - t * .47)
    new('j', t + 56, j, (6, 62))
    def ll(p, wd): p.line([(t / 2, ASC), (t / 2, H / 2 + 0), (wd, H / 2)])
    new('l', t + 66, ll, (62, 24))
    def k(p, wd):
        stem(p, t / 2, 0, ASC); s = t * 1.3; y0 = 215
        p.poly([(t * .8, y0), (wd - s, X), (wd, X), (t * .8, y0 - s * .72)]); p.poly([(wd * .37, 268), (wd * .37 + s * .5, 350), (wd + 12, 0), (wd + 12 - s, 0)])
    new('k', w - 6, k, (62, 18))
    def f(p, wd): x = 48 + t / 2; p.line([(x, 0), (x, ASC - H / 2 - b_), (x + b_, ASC - H / 2), (wd - 24, ASC - H / 2)]); bar(p, 0, wd - 14, X - H / 2, rc=1); p.poly([(wd - 26, ASC - H), (wd - H * SLOPE, ASC - H), (wd, ASC), (wd - 26, ASC)])
    new('f', 292 + (t - 100) * .6, f, (16, 12))
    def tt(p, wd): x = 48 + t / 2; p.line([(x, ASC - 60), (x, H / 2 + b_), (x + b_, H / 2), (wd - 8, H / 2)]); bar(p, 0, wd, X - H / 2, rc=1)
    new('t', 300 + (t - 100) * .6, tt, (16, 26))
    def g(p, wd): l, r, b, u = fr(wd, X); p.line(ring(l, b, r, u, a, 0, 0, b_), True); p.line([(r, X), (r, DESC + H / 2 + b_), (r - b_, DESC + H / 2), (l + 24, DESC + H / 2)])
    new('g', w, g, (46, 62))
    new('s', w - 40, lambda p, wd: S(p, wd, X, a, b_, X * .5), (40, 40))
    new('v', w + 16, lambda p, wd: V(p, wd, X), (12, 12)); new('w', w + 216, lambda p, wd: Ww(p, wd, X, X * .9), (14, 14))
    new('x', w + 12, lambda p, wd: Xx(p, wd, X), (12, 12)); new('z', w - 40, lambda p, wd: Z(p, wd, X), (34, 34))
    def y(p, wd): l, r, b, u = fr(wd, X); p.line([(l, X), (l, b + a * .7), (l + a * .7, b), (r, b)]); p.line([(r, X), (r, DESC + H / 2 + b_), (r - b_, DESC + H / 2), (l + 24, DESC + H / 2)])
    new('y', w - 6, y, (58, 62))

    # ---- cifras: todas igual de anchas
    Nw = 520 + (t - 100) * .55; adv = Nw + 104
    def fig(ch, f, wd=None): wd = wd or Nw; new(ch, wd, f, ((adv - wd) / 2,) * 2)
    fig('0', lambda p, wd: (O(p, wd), p.poly([(wd / 2 - t * .30, 268), (wd / 2 + t * .30, 330), (wd / 2 + t * .30, 432), (wd / 2 - t * .30, 370)])) if False else O(p, wd))
    def one(p, wd): x = wd - t / 2 - 135; stem(p, x, 0, CAP); p.poly([(x, CAP), (x - t * .1, CAP), (x - t * .5 - 150, CAP - 128), (x - t * .5 - 150, CAP - 128 - H * 1.12), (x, CAP - H * 1.55)])
    fig('1', one)
    def two(p, wd):
        l, r, b, u = fr(wd, CAP); m = 372
        p.line([(l, u - 150), (l, u - B), (l + B, u), (r - A * .8, u), (r, u - A * .8), (r, m + 20), (r - 70, m - 50), (l + 60, 200), (l, 140), (l, b), (r - 12, b)]); p.poly([(r - 14, 0), (wd - H * SLOPE, 0), (wd, H), (r - 14, H)])
    fig('2', two)
    def three(p, wd):
        l, r, b, u = fr(wd, CAP); m = 368
        p.line([(l, u - 128), (l, u - B), (l + B, u), (r - B, u), (r, u - B), (r, m + 58), (r - 58, m), (wd * .34, m)]); p.line([(wd * .34, m), (r - 58, m), (r, m - 58), (r, b + A * .8), (r - A * .8, b), (l + B, b), (l, b + B), (l, b + 128)])
    fig('3', three)
    def four(p, wd):
        x = wd - t / 2 - 66; stem(p, x, 0, CAP); y = 208; bar(p, 0, wd, y, rc=1); s = t * 1.22
        p.poly([(x - t * .5 - s * .62, CAP), (x + t * .5, CAP), (x + t * .5, CAP - 40), (s, y + H / 2 - 2), (0, y - H / 2), (0, y + H / 2 + 16)])
    fig('4', four, Nw + 20)
    def five(p, wd):
        l, r, b, u = fr(wd, CAP); m = 420
        p.line([(r - 14, u), (l, u), (l, m), (r - B, m), (r, m - B), (r, b + A), (r - A, b), (l + B, b), (l, b + B), (l, b + 122)]); p.poly([(r - 16, CAP - H), (wd - H * SLOPE - 8, CAP - H), (wd - 8, CAP), (r - 16, CAP)])
    fig('5', five)
    def six(p, wd): l, r, b, u = fr(wd, CAP); m = 414; p.line(ring(l, b, r, m, 0, B, A * .8, B), True); p.line([(l, 300), (l, u - A), (l + A, u), (r - B, u), (r, u - B), (r, u - 98)])
    fig('6', six)
    def seven(p, wd): bar(p, 0, wd, CAP - H / 2); s = t * 1.2; p.poly([(wd - s, CAP - H * .8), (wd, CAP - H * .8), (wd, CAP - H - 30), (wd * .27 + s, 0), (wd * .27, 0), (wd - s, CAP - H - 30)])
    fig('7', seven)
    def eight(p, wd): l, r, b, u = fr(wd, CAP); m = 368; p.line(ring(l + 14, m, r - 14, u, A * .6, B, B, B), True); p.line(ring(l, b, r, m, B, B, A * .8, B), True)
    fig('8', eight)
    def nine(p, wd): l, r, b, u = fr(wd, CAP); m = CAP - 414; p.line(ring(l, m, r, u, A * .8, B, 0, B), True); p.line([(r, 400), (r, b + A), (r - A, b), (l + B, b), (l, b + B), (l, b + 98)])
    fig('9', nine)

    # ---- signos
    dw = t * 1.16
    def sq(p, x, y, k=1): p.poly([(x, y), (x + dw * k - 12, y), (x + dw * k, y + t * 1.06 * k), (x + 12, y + t * 1.06 * k)])
    new('.', dw, lambda p, wd: sq(p, 0, 0), (42, 42)); new('…', dw * 3 + 160, lambda p, wd: [sq(p, i * (dw + 80), 0) for i in range(3)], (42, 42))
    def comma(p, x=0, y=0): p.poly([(x + 8, y + t * 1.06), (x + dw + 6, y + t * 1.06), (x + dw + 6, y + 10), (x + dw * .5, y - 118), (x - 6, y - 118), (x + 24, y)])
    new(',', dw, lambda p, wd: comma(p), (42, 42))
    new(':', dw, lambda p, wd: (sq(p, 0, 52), sq(p, 0, X - t * 1.06 - 10)), (46, 46)); new(';', dw, lambda p, wd: (comma(p), sq(p, 0, X - t * 1.06 - 10)), (46, 46))
    new('·', dw, lambda p, wd: sq(p, 0, 300), (52, 52))
    def quote(p, x): p.poly([(x + 2, CAP + 20), (x + dw + 2, CAP + 20), (x + dw * .72, CAP - 220), (x + dw * .26, CAP - 220)])
    new("'", dw, lambda p, wd: quote(p, 0), (36, 36)); new('"', dw * 2 + 56, lambda p, wd: (quote(p, 0), quote(p, dw + 56)), (36, 36))
    r9 = lambda p, x: comma(p, x, CAP + 20 - t * 1.06)
    def r6(p, x): c = Pen(t); comma(c, 0, 0); g = scale(c.shape(), -1, -1, origin=(dw / 2, 0)); p.parts.append(translate(g, x, CAP + 20 - 118))
    new('’', dw, lambda p, wd: r9(p, 0), (32, 32)); new('‘', dw, lambda p, wd: r6(p, 0), (32, 32))
    new('”', dw * 2 + 40, lambda p, wd: (r9(p, 0), r9(p, dw + 40)), (32, 32)); new('“', dw * 2 + 40, lambda p, wd: (r6(p, 0), r6(p, dw + 40)), (32, 32))
    new('!', dw, lambda p, wd: (sq(p, 0, 0), p.poly([(0, CAP), (dw, CAP), (dw * .82, 220), (dw * .18, 220)])), (52, 52))
    def ask(p, wd): l, r, b, u = fr(wd, CAP); p.line([(l, u - 120), (l, u - B), (l + B, u), (r - B, u), (r, u - B), (r, 440), (wd * .48, 330), (wd * .48, 215)]); sq(p, wd * .48 - dw / 2, 0)
    new('?', W - 70, ask, (30, 34))
    for up, dn in (('!', '¡'), ('?', '¿')):
        g_, wd, sb = G[up]; G[dn] = (translate(scale(g_, -1, -1, origin=(wd / 2, CAP / 2)), 0, -CAP + X), wd, sb)
    M_ = 300
    new('-', 300, lambda p, wd: bar(p, 0, wd, M_, lc=-1, rc=1), (40, 40)); new('–', 500, lambda p, wd: bar(p, 0, wd, M_, lc=-1, rc=1), (30, 30)); new('—', 800, lambda p, wd: bar(p, 0, wd, M_, lc=-1, rc=1), (30, 30))
    sg = 440; pm = lambda p, wd: (bar(p, 0, wd, 340), stem(p, wd / 2, 340 - wd / 2, 340 + wd / 2))
    new('+', sg, pm, ((adv - sg) / 2,) * 2); new('−', sg, lambda p, wd: bar(p, 0, wd, 340), ((adv - sg) / 2,) * 2)
    new('=', sg, lambda p, wd: (bar(p, 0, wd, 340 - H * .95), bar(p, 0, wd, 340 + H * .95)), (60, 60))
    def times(p, wd): q_ = wd / 2; s = t * .71; [p.poly([(0, 340 - q_ + s * e1) if 0 else (q_ - (q_ - s) * 1 - s, 0)] * 0 or [(q_ - 175 - s * .7, 340 - 175 * d_ + s * .7 * d_), (q_ - 175 + s * .7, 340 - 175 * d_ - s * .7 * d_), (q_ + 175 + s * .7, 340 + 175 * d_ - s * .7 * d_), (q_ + 175 - s * .7, 340 + 175 * d_ + s * .7 * d_)]) for d_ in (1, -1)]
    new('×', 440, times, (56, 56))
    def slash(p, wd): s = t * 1.05; p.poly([(0, -70), (s, -70), (wd, CAP + 50), (wd - s, CAP + 50)])
    new('/', 330 + t * .6, slash, (14, 14)); G['\\'] = (scale(G['/'][0], -1, 1, origin=(G['/'][1] / 2, 0)), G['/'][1], (14, 14))
    new('|', t * .8, lambda p, wd: p.poly([(0, -120), (wd, -120), (wd, ASC + 40), (0, ASC + 40)]), (80, 80))
    def lp(p, wd): p.line([(wd, ASC + 10 - H / 2), (t / 2 + 104, ASC + 10 - H / 2), (t / 2, ASC - 124), (t / 2, DESC + 184), (t / 2 + 104, DESC + H / 2 + 50), (wd, DESC + H / 2 + 50)])
    def lb(p, wd): p.line([(wd, ASC + 10 - H / 2), (t / 2, ASC + 10 - H / 2), (t / 2, DESC + H / 2 + 50), (wd, DESC + H / 2 + 50)])
    def mirror(x_, y_): g_, wd, sb = G[x_]; G[y_] = (scale(g_, -1, 1, origin=(wd / 2, 0)), wd, sb[::-1])
    new('(', t + 118, lp, (54, 24)); mirror('(', ')'); new('[', t + 90, lb, (64, 24)); mirror('[', ']')
    new('{', t + 118, lp, (54, 24)); mirror('{', '}')
    def lt(p, wd): s = t * .95; p.poly([(0, 340), (wd - s * .2, 590), (wd - s * .2, 590 - s * 1.25), (s * 1.3, 340), (wd - s * .2, 90 + s * 1.25), (wd - s * .2, 90)])
    new('<', 430, lt, (44, 44)); mirror('<', '>')
    def single(p, wd): s = t * 1.2; p.poly([(0, 285), (wd - s, 520), (wd, 520), (s, 285), (wd, 50), (wd - s, 50)])
    new('‹', t * 1.2 + 150, single, (40, 40)); mirror('‹', '›')
    def dbl(p, wd): single(p, t * 1.2 + 150); q_ = Pen(t); single(q_, t * 1.2 + 150); p.parts.append(translate(q_.shape(), t * 1.2 + 90, 0))
    new('«', t * 2.4 + 240, dbl, (40, 40)); mirror('«', '»')
    new('_', 500, lambda p, wd: bar(p, 0, wd, -90), (0, 0))
    def tri(p, wd): p.poly([(0, 330), (wd, 610), (wd, 50)])
    new('◂', 400, tri, (50, 50)); mirror('◂', '▸')
    def left(p, wd): s = t * 1.1; bar(p, s * .7, wd, 340); p.poly([(0, 340), (250, 590), (250 + s, 590), (s, 340), (250 + s, 90), (250, 90)])
    new('←', 620, left, (40, 40)); mirror('←', '→')
    def upa(p, wd): stem(p, wd / 2, 0, 660); s = t * 1.1; c = wd / 2; p.poly([(c, 700), (c + 250, 450), (c + 250, 450 - s), (c, 700 - s), (c - 250, 450 - s), (c - 250, 450)])
    new('↑', 500, upa, (50, 50)); g_, wd, sb = G['↑']; G['↓'] = (scale(g_, 1, -1, origin=(0, 350)), wd, sb)
    def pct(p, wd):
        q_ = t * .80; s = 235 + q_ * .4
        for x_, y_ in ((0, CAP - 300), (wd - s, 0)):
            g_ = Polygon(ring(x_, y_, x_ + s, y_ + 300, 62, 40, 62, 40)); p.parts.append(g_.difference(Polygon(ring(x_ + q_, y_ + q_ * .85, x_ + s - q_, y_ + 300 - q_ * .85, 24, 0, 24, 0))))
        k = t * .9; p.poly([(wd * .22, 0), (wd * .22 + k, 0), (wd * .78, CAP), (wd * .78 - k, CAP)])
    new('%', 700 + (t - 100) * .9, pct, (40, 40))
    def deg(p, wd): p.parts.append(Polygon(ring(0, CAP - 250, wd, CAP + 10, 70, 44, 70, 44)).difference(Polygon(ring(t * .68, CAP - 250 + t * .6, wd - t * .68, CAP + 10 - t * .6, 28, 0, 28, 0))))
    new('°', 260 + (t - 100) * .5, deg, (40, 40)); new('º', 260, deg, (40, 40))
    def amp(p, wd):
        l, r, b, u = fr(wd - 40, CAP); s = t * 1.2
        p.line([(l + 30, u - B - 50), (l + 30, u - B), (l + 30 + B, u), (r - 80 - B, u), (r - 80, u - B), (r - 80, 500), (l + 60, 330), (l, 270), (l, b + B), (l + B, b), (r - A, b), (r, b + A), (r, 300)]); p.poly([(l + 24, 560), (l + 24 + s, 560), (wd + 10, 0), (wd + 10 - s, 0)])
    new('&', W + 90, amp, (44, 24))
    def hsh(p, wd): [p.poly([(x_, 40), (x_ + t * .86, 40), (x_ + 60 + t * .86, CAP - 40), (x_ + 60, CAP - 40)]) for x_ in (90, wd - 150 - t * .86)]; bar(p, 0, wd - 24, 235); bar(p, 24, wd, 465)
    new('#', W + 40, hsh, (30, 30))
    new('*', 330, lambda p, wd: (p.line([(wd / 2, 420), (wd / 2, 720)], t=t * .7), p.line([(30, 495), (wd - 30, 645)], t=t * .7), p.line([(30, 645), (wd - 30, 495)], t=t * .7)), (30, 30))
    def star(p, wd):
        import math; c = wd / 2
        p.poly([(c + math.sin(i * math.pi / 5) * (c * 1.02 if i % 2 == 0 else c * .46), 330 + math.cos(i * math.pi / 5) * (c * 1.02 if i % 2 == 0 else c * .46)) for i in range(10)])
    new('★', 700, star, (30, 30)); g_, wd, sb = G['★']; G['☆'] = (g_.difference(scale(g_, .62, .62, origin=(350, 325))), wd, sb)
    def dollar(p, wd): S(p, wd); stem(p, wd / 2, -80, 60); stem(p, wd / 2, 640, 780)
    new('$', W - 14, dollar, (46, 46))
    def at(p, wd): l, r, b, u = fr(wd, CAP, -60); p.line([(r - 60, b), (l + B, b), (l, b + B), (l, u - A), (l + A, u), (r - B, u), (r, u - B), (r, 170), (r - 150, 170)], t=t * .8); p.line(ring(l + 170, 170, r - 150, 450, 50, 0, 0, 30), True, t=t * .8)
    new('@', W + 230, at, (44, 44))
    new('^', 400, lambda p, wd: p.poly([(0, 470), (wd / 2 - t * .4, CAP), (wd / 2 + t * .4, CAP), (wd, 470), (wd - t * 1.1, 470), (wd / 2, CAP - 110), (t * 1.1, 470)]), (30, 30))
    new('~', 460, lambda p, wd: p.line([(30, 300), (120, 385), (340, 295), (430, 380)]), (40, 40))
    new('`', 200, lambda p, wd: p.poly([(0, ASC + 20), (t * 1.2, ASC + 20), (200, ASC - 120), (200 - t * .8, ASC - 120)]), (30, 30))

    # ---- acentos
    def mark(name, cx, y, s=1):
        p = Pen(t); k = t * .95
        if name == 'acute': p.poly([(cx - 70, y), (cx - 70 + k * .85, y), (cx + 85 + k * .3, y + 130), (cx + 85 - k * .85, y + 130)])
        if name == 'grave': return scale(mark('acute', cx, y), -1, 1, origin=(cx, 0))
        if name == 'circ': p.poly([(cx - 150, y), (cx - k * .45, y + 135), (cx + k * .45, y + 135), (cx + 150, y), (cx + 150 - k * .95, y), (cx, y + 70), (cx - 150 + k * .95, y)])
        if name == 'tilde': p.line([(cx - 135, y + 35), (cx - 60, y + 95), (cx + 60, y + 38), (cx + 135, y + 98)], t=t * .72)
        if name == 'diaer': [p.poly([(cx + d_ - k * .46, y), (cx + d_ + k * .46, y), (cx + d_ + k * .46, y + k * .85), (cx + d_ - k * .46, y + k * .85)]) for d_ in (-95, 95)]
        if name == 'ring': p.parts.append(Polygon(ring(cx - 105, y, cx + 105, y + 190, 50, 50, 50, 50)).difference(Polygon(ring(cx - 105 + t * .6, y + t * .5, cx + 105 - t * .6, y + 190 - t * .5, 8, 8, 8, 8)).buffer(0)))
        if name == 'ced': p.line([(cx, 20), (cx, -70), (cx - 10, -140), (cx - 100, -140)], t=t * .7)
        return p.shape()
    names = {'\u0301': 'acute', '\u0300': 'grave', '\u0302': 'circ', '\u0303': 'tilde', '\u0308': 'diaer', '\u030a': 'ring', '\u0327': 'ced'}
    for c_ in 'ÁÉÍÓÚÀÈÌÒÙÂÊÎÔÛÄËÏÖÜÑÃÕÇÅÝáéíóúàèìòùâêîôûäëïöüñãõçåýÿ':
        base, mk = unicodedata.normalize('NFD', c_); src = 'ı' if base == 'i' else base; g_, wd, sb = G[src]
        top = 0 if mk == '\u0327' else (CAP if base.isupper() else X) + 45
        G[c_] = (unary_union([g_, mark(names[mk], wd / 2, top)]), wd, (max(sb[0], 100), max(sb[1], 100)) if base in 'iI' else sb)
    G[' '] = (Polygon(), 0, (118, 118)); G['\u00a0'] = G[' ']; G['\u2009'] = (Polygon(), 0, (60, 60))
    return G

KERN = [('T', 'aceoqgdsmnpruvwxyz', -62), ('T', 'A', -70), ('A', 'TVY', -56), ('A', 'vwy', -20), ('VWY', 'A', -50), ('VY', 'aceoqgds', -40), ('W', 'aceoqgds', -22), ('L', 'TVY', -80), ('L', 'vwy', -40), ('L', "'’”\"", -90),
        ('P', 'A', -70), ('F', 'A', -56), ('PFTVWY', '.,…', -90), ('F', 'aceo', -24), ('r', '.,…', -64), ('r', 'aceoqgd', -16), ('vwy', '.,', -40), ('R', 'TVY', -18), ('K', 'OCGQ', -24), ('k', 'aceoqgd', -18), ('L', 'OCGQ', -14), ('T', '-–:', -50), ('-–', 'T', -50)]

def build(style, weight, t, out):
    G = glyphs(t); order = ['.notdef'] + list(G); name = {c: (f'uni{ord(c):04X}') for c in G}
    fb = FontBuilder(1000, isTTF=True); fb.setupGlyphOrder(['.notdef'] + [name[c] for c in G]); fb.setupCharacterMap({ord(c): name[c] for c in G})
    table, metrics = {}, {}
    pen = TTGlyphPen(None); table['.notdef'] = pen.glyph(); metrics['.notdef'] = (500, 0)
    for c, (g, wd, (sl, sr)) in G.items():
        pen = TTGlyphPen(None); g = g.simplify(1.2)
        for poly in (g.geoms if isinstance(g, MultiPolygon) else [g]):
            if poly.is_empty: continue
            for i, r in enumerate([poly.exterior, *poly.interiors]):
                pts = [(round(x + sl), round(y)) for x, y in r.coords[:-1]]
                area = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))
                if (area > 0) == (i == 0): pts.reverse()   # exterior a derechas
                pen.moveTo(pts[0]); [pen.lineTo(q) for q in pts[1:]]; pen.closePath()
        gl = pen.glyph(); table[name[c]] = gl; metrics[name[c]] = (round(wd + sl + sr), 0)
    fb.setupGlyf(table)
    for k, (adv, _) in list(metrics.items()): metrics[k] = (adv, getattr(table[k], 'xMin', 0) or 0)
    fb.setupHorizontalMetrics(metrics); fb.setupHorizontalHeader(ascent=930, descent=-250)
    fb.setupNameTable({'familyName': 'G-Force', 'styleName': style, 'uniqueFontIdentifier': f'G-Force {style} 1.0', 'fullName': f'G-Force {style}', 'psName': f'GForce-{style}', 'version': 'Version 1.000'})
    fb.setupOS2(sTypoAscender=930, sTypoDescender=-250, sTypoLineGap=0, usWinAscent=960, usWinDescent=260, sxHeight=X, sCapHeight=CAP, usWeightClass=weight, fsSelection=0x40, version=4)
    fb.setupPost()
    rules = '\n'.join(f"pos {name[a]} {name[b]} {v};" for A_, B_, v in KERN for a in A_ for b in B_)
    addOpenTypeFeaturesFromString(fb.font, 'languagesystem DFLT dflt; languagesystem latn dflt; feature kern {\n' + rules + '\n} kern;')
    fb.font.flavor = 'woff2'; fb.save(out); print(out)

if __name__ == '__main__':
    out = sys.argv[1]
    for style, weight, t in (('Medium', 500, 94), ('Bold', 700, 116), ('Black', 900, 146)): build(style, weight, t, f'{out}/g-force-{weight}.woff2')
