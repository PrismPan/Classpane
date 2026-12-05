import argparse
import math
import struct
import zlib
from pathlib import Path
from typing import Callable


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else hi if v > hi else v


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * clamp(t)


def dist_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    abx = bx - ax
    aby = by - ay
    ab2 = abx * abx + aby * aby
    if ab2 <= 1e-12:
        return math.hypot(px - ax, py - ay)
    t = clamp(((px - ax) * abx + (py - ay) * aby) / ab2, 0.0, 1.0)
    return math.hypot(px - (ax + t * abx), py - (ay + t * aby))


def sdf_rounded_box(px: float, py: float, cx: float, cy: float, half_w: float, half_h: float, r: float) -> float:
    qx = abs(px - cx) - (half_w - r)
    qy = abs(py - cy) - (half_h - r)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    return outside + inside - r


def sdf_polygon(px: float, py: float, pts: list[tuple[float, float]]) -> float:
    n = len(pts)
    d2 = (px - pts[0][0]) ** 2 + (py - pts[0][1]) ** 2
    s = 1.0
    j = n - 1
    for i in range(n):
        ix, iy = pts[i]
        jx, jy = pts[j]
        ex = jx - ix
        ey = jy - iy
        wx = px - ix
        wy = py - iy
        denom = ex * ex + ey * ey
        t = clamp((wx * ex + wy * ey) / denom if denom > 1e-12 else 0.0)
        bx = wx - ex * t
        by = wy - ey * t
        d2 = min(d2, bx * bx + by * by)

        c1 = py >= iy
        c2 = px * ey < jy * ix - jx * iy  # handled accurately below
        cond = (c1, py >= jy, ex * wy > ey * wx)
        if (cond[0] and not cond[1] and not cond[2]) or (not cond[0] and cond[1] and cond[2]):
            s *= -1.0
        j = i
    return s * math.sqrt(d2)


def sample_polyline(px: float, py: float, pts: list[tuple[float, float]]) -> float:
    best = 1e9
    for i in range(len(pts) - 1):
        best = min(best, dist_segment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]))
    return best


def encode_png(size_w: int, size_h: int, rgba_bytes: bytearray) -> bytes:
    rows = bytearray()
    stride = size_w * 4
    for y in range(size_h):
        rows.append(0)
        rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size_w, size_h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(rows), 9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


# ==================== Glyph Evaluators (return (primary_d, secondary_d)) ====================
# Negative distance means inside the crisp white glyph silhouette in 24x24 space.

def glyph_app(gx: float, gy: float) -> tuple[float, float]:
    stroke_r = 1.15
    dx = gx - 12.0
    dy = gy - 12.0
    dist_c = math.hypot(dx, dy)
    ang = math.atan2(dy, dx)
    start_gap = -math.pi / 2.0
    end_gap = math.atan2(-3.07, 7.12)
    if start_gap < ang < end_gap:
        d_arc = min(math.hypot(gx - 12.0, gy - 4.25), math.hypot(gx - 19.12, gy - 8.93))
    else:
        d_arc = abs(dist_c - 7.75)

    d_h1 = dist_segment(gx, gy, 12.0, 7.4, 12.0, 12.2)
    d_h2 = dist_segment(gx, gy, 12.0, 12.2, 15.5, 14.1)
    d_dot = math.hypot(gx - 18.25, gy - 5.75) - 1.78
    return min(min(d_arc, d_h1, d_h2) - stroke_r, d_dot), 1e9


def glyph_course(gx: float, gy: float) -> tuple[float, float]:
    # Symmetrical open book
    ax = 12.0 + abs(gx - 12.0)
    t_x = (ax - 12.0) / 7.6

    # Top and bottom gently arched page contours sampled cleanly
    def book_y(t: float, is_top: bool) -> float:
        base = 7.2 if is_top else 18.0
        # Slight upward arch in page middle, dipping back slightly toward outer corner
        arch = -1.75 * math.sin(t * math.pi * 0.88)
        return base + arch

    steps = 12
    top_pts = [(12.0 + (i / steps) * 7.6, book_y(i / steps, True)) for i in range(steps + 1)]
    bot_pts = [(12.0 + (i / steps) * 7.6, book_y(i / steps, False)) for i in range(steps + 1)]

    d_top = sample_polyline(ax, gy, top_pts)
    d_bot = sample_polyline(ax, gy, bot_pts)
    d_outer = dist_segment(ax, gy, 19.6, top_pts[-1][1], 19.6, bot_pts[-1][1])
    d_spine = dist_segment(gx, gy, 12.0, 7.2, 12.0, 18.0)

    d_primary = min(d_top, d_bot, d_outer, d_spine) - 0.92

    # Soft inner reading lines on both pages
    line1_pts = [(12.0 + (i / 6) * 7.6, book_y(i / 6, True) + 3.6) for i in range(1, 5)]
    line2_pts = [(12.0 + (i / 6) * 7.6, book_y(i / 6, True) + 6.7) for i in range(1, 5)]
    d_secondary = min(sample_polyline(ax, gy, line1_pts), sample_polyline(ax, gy, line2_pts)) - 0.72
    return d_primary, d_secondary


def glyph_temp(gx: float, gy: float) -> tuple[float, float]:
    # Rounded calendar frame
    d_box = sdf_rounded_box(gx, gy, 12.0, 13.0, 7.4, 6.4, 2.0)
    d_frame = abs(d_box) - 0.88
    d_pin_l = dist_segment(gx, gy, 8.2, 4.7, 8.2, 7.2) - 0.92
    d_pin_r = dist_segment(gx, gy, 15.8, 4.7, 15.8, 7.2) - 0.92
    d_div = dist_segment(gx, gy, 4.8, 10.1, 19.2, 10.1) - 0.78

    # Crisp 4-point sparkle star in center (12, 14.8)
    sx = (gx - 12.0) / 3.1
    sy = (gy - 14.8) / 3.1
    ax = abs(sx)
    ay = abs(sy)
    if ax < 1.2 and ay < 1.2:
        # Four pinched Bezier-like diamond arcs approximated by exact polygon star!
        star_pts = [
            (0.0, -3.1), (0.85, -0.85), (3.1, 0.0), (0.85, 0.85),
            (0.0, 3.1), (-0.85, 0.85), (-3.1, 0.0), (-0.85, -0.85),
        ]
        d_star = sdf_polygon(gx - 12.0, gy - 14.8, star_pts) - 0.15
    else:
        d_star = 1e9

    return min(d_frame, d_pin_l, d_pin_r, d_div, d_star), 1e9


def glyph_exam(gx: float, gy: float) -> tuple[float, float]:
    # Graduation cap (mortarboard + bold skullcap arch + tassel)
    diamond = [(12.0, 4.7), (20.9, 9.3), (12.0, 13.9), (3.1, 9.3)]
    d_top = sdf_polygon(gx, gy, diamond) - 0.25

    # Tassel cord & bead hanging from right tip (19.6, 9.8)
    d_cord = dist_segment(gx, gy, 19.6, 10.0, 19.6, 15.8) - 0.72
    d_bead = math.hypot(gx - 19.6, gy - 16.8) - 1.15

    # Crisp outlined skullcap band underneath mortarboard
    cap_pts = []
    steps = 16
    for i in range(steps + 1):
        t = i / steps
        ang = math.pi * (1.0 - t)  # left-to-right bottom bowl
        px = 12.0 - 5.1 * math.cos(ang)
        py = 14.2 + 2.8 * math.sin(ang)
        cap_pts.append((px, py))
    d_bowl = sample_polyline(gx, gy, cap_pts) - 0.90
    d_side_l = dist_segment(gx, gy, 6.9, 11.7, 6.9, 14.2) - 0.90
    d_side_r = dist_segment(gx, gy, 17.1, 11.7, 17.1, 14.2) - 0.90
    d_cap = max(min(d_bowl, d_side_l, d_side_r), -(sdf_polygon(gx, gy, diamond) - 1.25))

    return min(d_top, d_cord, d_bead, d_cap), 1e9


def glyph_todo(gx: float, gy: float) -> tuple[float, float]:
    # Crisp checkmark inside translucent frosted ring
    d_ring = abs(math.hypot(gx - 12.0, gy - 12.0) - 8.1) - 0.82
    d_c1 = dist_segment(gx, gy, 7.6, 12.3, 10.7, 15.4)
    d_c2 = dist_segment(gx, gy, 10.7, 15.4, 16.8, 9.0)
    d_check = min(d_c1, d_c2) - 1.22
    return d_check, d_ring


def glyph_overdue(gx: float, gy: float) -> tuple[float, float]:
    # Twin-bell alarm clock with urgent exclamation inside
    d_clock = abs(math.hypot(gx - 12.0, gy - 13.0) - 6.3) - 0.88

    # Twin top ears/bells symmetric around x=12
    ax = 12.0 + abs(gx - 12.0)
    d_ear = dist_segment(ax, gy, 15.4, 5.2, 18.8, 7.9) - 1.05
    d_foot = dist_segment(ax, gy, 16.2, 18.0, 17.6, 19.5) - 0.82

    # Crisp exclamation mark inside dial
    d_bar = dist_segment(gx, gy, 12.0, 9.5, 12.0, 13.2) - 0.92
    d_dot = math.hypot(gx - 12.0, gy - 15.8) - 1.02

    return min(d_clock, d_ear, d_foot, d_bar, d_dot), 1e9


def glyph_system(gx: float, gy: float) -> tuple[float, float]:
    # Classic rounded Apple/Fluent notification bell
    ax = 12.0 + abs(gx - 12.0)

    # Rounded dome circle centered at (12, 10.2), r = 4.6 (upper hemisphere)
    if gy <= 10.2:
        d_dome = abs(math.hypot(ax - 12.0, gy - 10.2) - 4.6)
    else:
        # Smoothly descend vertical side from (16.6, 10.2) down to (16.8, 13.4), then flare out to brim tip (18.9, 15.8)
        d_wall = dist_segment(ax, gy, 16.6, 10.2, 16.6, 13.0)
        d_flare = dist_segment(ax, gy, 16.6, 13.0, 18.9, 15.7)
        d_dome = min(d_wall, d_flare)

    d_brim = dist_segment(gx, gy, 5.1, 15.7, 18.9, 15.7)
    d_top_dot = math.hypot(gx - 12.0, gy - 4.6) - 0.92
    d_clapper = abs(math.hypot(gx - 12.0, gy - 16.8) - 2.15) - 0.85
    d_clapper_clipped = max(d_clapper, 16.0 - gy)

    return min(min(d_dome, d_brim) - 0.92, d_top_dot, d_clapper_clipped), 1e9


def render_icon(
    size: int,
    c1: tuple[float, float, float],
    c2: tuple[float, float, float],
    glyph_fn: Callable[[float, float], tuple[float, float]],
    ss: int = 3,
    glyph_scale: float = 0.62,
) -> tuple[bytes, bytearray]:
    step = 1.0 / ss
    samples = ss * ss
    rgba = bytearray(size * size * 4)
    inv_scale = 24.0 / glyph_scale

    pad = size * 0.04
    half_ext = size * 0.5 - pad
    rad = size * 0.255
    aa_px = max(0.8, size * 0.009)
    rim_width = max(1.4, size * 0.022)

    for y in range(size):
        for x in range(size):
            acc_r = 0.0
            acc_g = 0.0
            acc_b = 0.0
            acc_a = 0.0
            for sy in range(ss):
                py = y + (sy + 0.5) * step
                ny = py / size
                gy = 12.0 + (ny - 0.5) * inv_scale
                for sx in range(ss):
                    px = x + (sx + 0.5) * step
                    nx = px / size
                    gx = 12.0 + (nx - 0.5) * inv_scale

                    d_box = sdf_rounded_box(px, py, size * 0.5, size * 0.5, half_ext, half_ext, rad)
                    bg_alpha = clamp(0.5 - d_box / aa_px)
                    if bg_alpha <= 0.001:
                        continue

                    # Rich diagonal Liquid Glass gradient
                    grad_t = clamp((nx * 0.85 + ny * 1.15) * 0.5)
                    br = lerp(c1[0], c2[0], grad_t)
                    bg = lerp(c1[1], c2[1], grad_t)
                    bb = lerp(c1[2], c2[2], grad_t)

                    # Soft top-left specular glass sheen
                    spot_d2 = ((nx - 0.24) / 0.45) ** 2 + ((ny - 0.20) / 0.40) ** 2
                    sheen = 0.20 * math.exp(-spot_d2)
                    br = lerp(br, 255.0, sheen)
                    bg = lerp(bg, 255.0, sheen)
                    bb = lerp(bb, 255.0, sheen)

                    # Top-weighted inner specular rim
                    if d_box > -rim_width:
                        rim_t = clamp(1.0 - abs(d_box + rim_width * 0.45) / (rim_width * 0.55))
                        rim_alpha = rim_t * lerp(0.32, 0.08, ny)
                        br = lerp(br, 255.0, rim_alpha)
                        bg = lerp(bg, 255.0, rim_alpha)
                        bb = lerp(bb, 255.0, rim_alpha)

                    # Soft drop shadow under white glyph (displaced down by +0.6 in 24x24 space)
                    sh_p, sh_s = glyph_fn(gx, gy - 0.65)
                    sh_cov = clamp(0.5 - min(sh_p, sh_s) / 0.95) * 0.16
                    br = lerp(br, 8.0, sh_cov)
                    bg = lerp(bg, 14.0, sh_cov)
                    bb = lerp(bb, 28.0, sh_cov)

                    # Crisp foreground glyphs
                    d_prim, d_sec = glyph_fn(gx, gy)
                    fg_aa = 0.24
                    sec_cov = clamp(0.5 - d_sec / fg_aa) * 0.58
                    prim_cov = clamp(0.5 - d_prim / fg_aa)
                    fg_cov = max(prim_cov, sec_cov)

                    r = lerp(br, 255.0, fg_cov)
                    g = lerp(bg, 255.0, fg_cov)
                    b = lerp(bb, 255.0, fg_cov)

                    acc_r += r * bg_alpha
                    acc_g += g * bg_alpha
                    acc_b += b * bg_alpha
                    acc_a += bg_alpha

            a_avg = acc_a / samples
            idx = (y * size + x) * 4
            if a_avg <= 1e-4:
                rgba[idx : idx + 4] = b"\x00\x00\x00\x00"
            else:
                rgba[idx] = int(clamp(round(acc_r / acc_a), 0, 255))
                rgba[idx + 1] = int(clamp(round(acc_g / acc_a), 0, 255))
                rgba[idx + 2] = int(clamp(round(acc_b / acc_a), 0, 255))
                rgba[idx + 3] = int(clamp(round(a_avg * 255.0), 0, 255))

    return encode_png(size, size, rgba), rgba


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Generate high-DPI Liquid Glass Windows Toast notification icons for Classpane."
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=repo_root / "native" / "src" / "icons",
        help="Target directory for generated PNG icon assets.",
    )
    parser.add_argument(
        "--preview",
        type=Path,
        default=None,
        help="Optional output path for a 1x6 dark-card composite preview strip PNG.",
    )
    args = parser.parse_args()

    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    specs = [
        ("toast_app.png", 256, (56.0, 189.0, 248.0), (2.0, 132.0, 199.0), glyph_app, 2, 0.68),
        ("toast_course.png", 192, (56.0, 189.0, 248.0), (2.0, 132.0, 199.0), glyph_course, 3, 0.62),
        ("toast_temp.png", 192, (167.0, 139.0, 250.0), (124.0, 58.0, 237.0), glyph_temp, 3, 0.62),
        ("toast_exam.png", 192, (245.0, 158.0, 11.0), (217.0, 119.0, 6.0), glyph_exam, 3, 0.64),
        ("toast_todo.png", 192, (52.0, 211.0, 153.0), (5.0, 150.0, 105.0), glyph_todo, 3, 0.64),
        ("toast_overdue.png", 192, (251.0, 113.0, 133.0), (225.0, 29.0, 72.0), glyph_overdue, 3, 0.64),
        ("toast_system.png", 192, (100.0, 116.0, 139.0), (51.0, 65.0, 85.0), glyph_system, 3, 0.62),
    ]

    tiles_192: list[bytearray] = []
    for name, size, c1, c2, fn, ss, scale in specs:
        png_data, rgba = render_icon(size, c1, c2, fn, ss=ss, glyph_scale=scale)
        p = out_dir / name
        p.write_bytes(png_data)
        print(f"Wrote {p} ({len(png_data)} bytes, {size}x{size})")
        if size == 192:
            tiles_192.append(rgba)

    # Also emit a 1x6 horizontal composite strip on dark card background to visually inspect all 6 icons cleanly
    tile_sz = 192
    gap = 20
    pad_xy = 24
    sheet_w = pad_xy * 2 + len(tiles_192) * tile_sz + (len(tiles_192) - 1) * gap
    sheet_h = pad_xy * 2 + tile_sz
    sheet = bytearray(sheet_w * sheet_h * 4)
    # Windows 11 dark notification card background #20232a
    for y in range(sheet_h):
        for x in range(sheet_w):
            i = (y * sheet_w + x) * 4
            sheet[i : i + 4] = bytes((32, 35, 42, 255))

    for idx, tile in enumerate(tiles_192):
        ox = pad_xy + idx * (tile_sz + gap)
        oy = pad_xy
        for ty in range(tile_sz):
            for tx in range(tile_sz):
                si = (ty * tile_sz + tx) * 4
                sa = tile[si + 3] / 255.0
                if sa <= 0.0:
                    continue
                di = ((oy + ty) * sheet_w + (ox + tx)) * 4
                sheet[di] = int(round(tile[si] * sa + sheet[di] * (1.0 - sa)))
                sheet[di + 1] = int(round(tile[si + 1] * sa + sheet[di + 1] * (1.0 - sa)))
                sheet[di + 2] = int(round(tile[si + 2] * sa + sheet[di + 2] * (1.0 - sa)))
                sheet[di + 3] = 255

    if args.preview is not None:
        preview: Path = args.preview
        preview.parent.mkdir(parents=True, exist_ok=True)
        preview.write_bytes(encode_png(sheet_w, sheet_h, sheet))
        print(f"Wrote preview strip {preview}")


if __name__ == "__main__":
    main()
