"""Compose the Codegeist demo video from real screenshots and real command output.

Slides are rendered with PIL (1920x1080), then joined with 0.6s crossfades by ffmpeg.
Every product slide is a screenshot of the built Custom UI running against the seeded
dataset; every terminal slide is the literal stdout of the command named in its kicker.
"""

import os
import subprocess
import textwrap

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1920, 1080
FRAMES = "/workspace/downloads/codegeist2026_frames"
CAPTURE = "/workspace/downloads/codegeist2026_capture"
OUT_DIR = "/workspace/downloads/codegeist2026_slides"
OUT = "/workspace/downloads/codegeist2026_demo.mp4"

FONT_DIR = "/usr/share/fonts/truetype/liberation"
SANS = f"{FONT_DIR}/LiberationSans-Regular.ttf"
SANS_B = f"{FONT_DIR}/LiberationSans-Bold.ttf"
MONO = f"{FONT_DIR}/LiberationMono-Regular.ttf"
MONO_B = f"{FONT_DIR}/LiberationMono-Bold.ttf"

INK = (16, 24, 40)
MUTED = (91, 101, 119)
ACCENT = (12, 102, 228)
BG = (246, 248, 251)
DARK = (13, 17, 23)
DARK_2 = (22, 27, 34)


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap(draw, text, fnt, max_width):
    words = text.split()
    lines, current = [], ""
    for word in words:
        probe = f"{current} {word}".strip()
        if draw.textlength(probe, font=fnt) <= max_width:
            current = probe
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def gradient(w, h, top, bottom):
    img = Image.new("RGB", (1, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        px[0, y] = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
    return img.resize((w, h))


def dot_grid(img, step=48, color=(255, 255, 255, 8)):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for x in range(0, img.size[0], step):
        for y in range(0, img.size[1], step):
            d.ellipse((x, y, x + 2, y + 2), fill=color)
    return Image.alpha_composite(img.convert("RGBA"), layer)


def rounded_shadow(canvas, box, radius=16, blur=26, alpha=52):
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(shadow)
    x0, y0, x1, y1 = box
    d.rounded_rectangle((x0 + 4, y0 + 12, x1 + 4, y1 + 16), radius=radius, fill=(15, 25, 45, alpha))
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    return Image.alpha_composite(canvas.convert("RGBA"), shadow)


def paste_fit(canvas, path, box, radius=14, border=True, crop=None):
    x0, y0, x1, y1 = box
    img = Image.open(path).convert("RGBA")
    if crop:
        img = img.crop(crop)
    scale = min((x1 - x0) / img.width, (y1 - y0) / img.height)
    size = (max(1, int(img.width * scale)), max(1, int(img.height * scale)))
    img = img.resize(size, Image.LANCZOS)
    px = x0 + ((x1 - x0) - size[0]) // 2
    py = y0 + ((y1 - y0) - size[1]) // 2
    canvas = rounded_shadow(canvas, (px, py, px + size[0], py + size[1]), radius=radius)
    canvas.paste(img, (px, py))
    if border:
        d = ImageDraw.Draw(canvas)
        d.rounded_rectangle((px, py, px + size[0], py + size[1]), radius=radius, outline=(214, 220, 230, 255), width=2)
    return canvas


def header(canvas, kicker, title, dark=False):
    d = ImageDraw.Draw(canvas)
    title_color = (255, 255, 255) if dark else INK
    kicker_color = (120, 180, 255) if dark else ACCENT
    d.text((96, 62), kicker.upper(), font=font(SANS_B, 20), fill=kicker_color)
    lines = wrap(d, title, font(SANS_B, 44), W - 260)
    y = 100
    for line in lines[:2]:
        d.text((96, y), line, font=font(SANS_B, 44), fill=title_color)
        y += 52
    return y


def footer(canvas, text, dark=False):
    d = ImageDraw.Draw(canvas)
    d.text((96, H - 62), text, font=font(SANS, 22), fill=(160, 170, 185) if dark else MUTED)


def slide_title():
    canvas = gradient(W, H, (11, 18, 34), (24, 34, 66))
    canvas = dot_grid(canvas)
    canvas = canvas.convert("RGB")
    d = ImageDraw.Draw(canvas)

    # mark
    d.rounded_rectangle((96, 300, 148, 352), radius=12, fill=(12, 102, 228))
    d.text((112, 310), "K", font=font(SANS_B, 26), fill=(255, 255, 255))

    d.text((96, 384), "CODEGEIST 2026  ·  APPS FOR SOFTWARE TEAMS", font=font(SANS_B, 22), fill=(130, 175, 255))
    d.text((96, 432), "Who actually knows the work?", font=font(SANS_B, 78), fill=(255, 255, 255))
    sub = "Keystone for Jira builds an expertise and bus-factor map from the comments, status moves and worklogs your team already leaves behind."
    y = 545
    for line in wrap(d, sub, font(SANS, 30), 1240):
        d.text((96, y), line, font=font(SANS, 30), fill=(196, 205, 222))
        y += 40

    chips = ["Rovo agent", "Rovo skill", "Atlassian MCP", "5 tools"]
    x = 96
    for chip in chips:
        w = d.textlength(chip, font=font(SANS_B, 20)) + 34
        d.rounded_rectangle((x, 700, x + w, 744), radius=22, outline=(70, 92, 130), width=2)
        d.text((x + 17, 710), chip, font=font(SANS_B, 20), fill=(170, 195, 235))
        x += w + 14
    return canvas


def slide_problem():
    canvas = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(canvas)
    header(canvas, "The problem", "Jira records who is assigned. Not who knows.")
    d = ImageDraw.Draw(canvas)

    body = [
        "When the person who has debugged settlement for two years is away, the team finds out the expensive way.",
        "The knowledge is already there — 13 comments, 3 status moves, 4 worklogs on one issue. Nobody sees its shape.",
    ]
    y = 236
    for paragraph in body:
        for line in wrap(d, paragraph, font(SANS, 26), 900):
            d.text((96, y), line, font=font(SANS, 26), fill=MUTED)
            y += 36
        y += 14

    # real share numbers for PAY-412 / settlement-engine
    rows = [("Mina Park", 58), ("Jonas Weber", 14), ("Priya Shah", 13), ("Ana Ruiz", 10), ("Sam Okafor", 5)]
    bx, by = 96, 470
    d.text((bx, by - 44), "settlement-engine · share of the evidence", font=font(SANS_B, 20), fill=MUTED)
    for i, (name, share) in enumerate(rows):
        top = by + i * 62
        d.text((bx, top - 4), name, font=font(SANS, 22), fill=INK)
        bar_x = bx + 260
        width = int(share / 58 * 700)
        d.rounded_rectangle((bar_x, top, bar_x + 700, top + 22), radius=11, fill=(228, 233, 240))
        color = (201, 55, 44) if i == 0 else (150, 162, 180)
        d.rounded_rectangle((bar_x, top, bar_x + max(8, width), top + 22), radius=11, fill=color)
        d.text((bar_x + 720, top - 4), f"{share}%", font=font(SANS_B, 22), fill=color if i == 0 else MUTED)

    d.text((96, 830), "One person holds 58% of everything the team has ever written here.", font=font(SANS_B, 28), fill=(201, 55, 44))
    footer(canvas, "Seeded Payments Platform dataset — the same shape the Jira source produces")
    return canvas


def slide_shot(kicker, title, image, caption, crop=None):
    canvas = Image.new("RGB", (W, H), BG)
    header(canvas, kicker, title)
    canvas = paste_fit(canvas, os.path.join(FRAMES, image), (96, 202, W - 96, H - 132), crop=crop)
    footer(canvas, caption)
    return canvas


def slide_terminal(kicker, title, text, caption, max_lines=21):
    canvas = gradient(W, H, (10, 14, 22), (16, 22, 34)).convert("RGB")
    header(canvas, kicker, title, dark=True)
    d = ImageDraw.Draw(canvas)

    card = (96, 210, W - 96, H - 132)
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle(card, radius=14, fill=(20, 26, 38, 255), outline=(48, 58, 80, 255), width=2)
    for i, color in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        ld.ellipse((card[0] + 26 + i * 26, card[1] + 22, card[0] + 40 + i * 26, card[1] + 36), fill=color)
    canvas = Image.alpha_composite(canvas.convert("RGBA"), layer).convert("RGB")
    d = ImageDraw.Draw(canvas)

    raw_lines = []
    for line in text.splitlines():
        if not line.strip():
            raw_lines.append("")
            continue
        raw_lines.extend(textwrap.wrap(line, width=104, subsequent_indent="   ") or [""])

    body_font = font(MONO, 20)
    start_y = card[1] + 56
    line_height = 29
    fits = max(1, (card[3] - start_y - 26) // line_height)
    limit = min(max_lines, fits)
    y = start_y
    for line in raw_lines[:limit]:
        color = (170, 180, 200)
        if line.startswith("tool:"):
            color = (130, 175, 255)
        elif "passed" in line or "✓" in line or "0 error" in line:
            color = (110, 220, 160)
        elif line.startswith("  "):
            color = (150, 200, 255)
        d.text((card[0] + 34, y), line, font=body_font, fill=color)
        y += line_height
    if len(raw_lines) > limit:
        d.text((card[0] + 34, y + 2), f"… {len(raw_lines) - limit} more lines", font=body_font, fill=(110, 120, 140))

    footer(canvas, caption, dark=True)
    return canvas


def slide_close():
    canvas = gradient(W, H, (11, 18, 34), (30, 42, 78))
    canvas = dot_grid(canvas).convert("RGB")
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((96, 300, 148, 352), radius=12, fill=(12, 102, 228))
    d.text((112, 310), "K", font=font(SANS_B, 26), fill=(255, 255, 255))
    d.text((96, 390), "Keystone for Jira", font=font(SANS_B, 72), fill=(255, 255, 255))
    d.text((96, 486), "Know who knows — before you need to.", font=font(SANS, 34), fill=(196, 205, 222))

    rows = [
        ("Category", "Apps for Software Teams"),
        ("Bonus", "Best agents (rovo:agent + rovo:skill) · Best app with Atlassian MCP"),
        ("Built on", "Forge · Custom UI · Node.js 22 · TypeScript · Jira REST v3"),
    ]
    y = 600
    for label, value in rows:
        d.text((96, y), label.upper(), font=font(SANS_B, 18), fill=(120, 160, 220))
        d.text((300, y - 4), value, font=font(SANS, 26), fill=(220, 228, 240))
        y += 58
    footer(canvas, "MIT licensed · 66 unit tests · manifest validated against Atlassian's schema", dark=True)
    return canvas


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(CAPTURE, "agent.txt"), encoding="utf-8") as handle:
        agent_text = handle.read()
    who_part, _, tools_part = agent_text.partition("tool: component-bus-factor")
    tools_text = "tool: component-bus-factor" + tools_part
    with open(os.path.join(CAPTURE, "tests.txt"), encoding="utf-8") as handle:
        tests_text = handle.read()
    with open(os.path.join(CAPTURE, "manifest.txt"), encoding="utf-8") as handle:
        manifest_text = handle.read()

    slides = [
        (slide_title(), 7.0),
        (slide_problem(), 11.0),
        (slide_shot("Issue panel", "Open any issue: who knows this, and how much is at stake",
                    "01-issue-panel.png",
                    "Ranked knowers with shares, a risk headline, and the evidence counts behind each name.",
                    crop=(0, 0, 2080, 800)), 12.0),
        (slide_shot("Evidence", "Every ranking opens up to its evidence",
                    "02-issue-evidence.png",
                    "No black box: the exact comment, status move or worklog behind each score.",
                    crop=(0, 760, 2080, 1560)), 12.0),
        (slide_shot("Handoff brief", "One click: a brief you can send",
                    "03b-modal.png",
                    "Who knows it, where the knowledge sits, and what the new owner should do first."), 12.0),
        (slide_shot("Knowledge map", "The whole project, by bus factor",
                    "04-knowledge-map.png",
                    "Five components, five gaps — ranked by what will hurt first.",
                    crop=(0, 0, 2420, 1320)), 12.0),
        (slide_shot("Knowledge map", "The worst case is already on the map",
                    "05-knowledge-map-detail.png",
                    "fraud-rules: the person who knew it left. reporting-etl: nobody ever really knew it.",
                    crop=(0, 640, 2420, 1800)), 12.0),
        (slide_terminal("Rovo agent · MCP tool", "The same answers for any agent", who_part,
                        "A Rovo agent, a reusable skill and five MCP tools call the identical handler layer."), 13.0),
        (slide_terminal("Rovo agent · MCP tools", "Bus factor and gaps, as a tool result", tools_text,
                        "component-bus-factor · find-knowledge-gaps — structured for agents, readable for people."), 13.0),
        (slide_terminal("Verification", "66 tests on the logic that produces the numbers", tests_text,
                        "Scoring, bus factor, gap detection, handler layer, ADF and the Forge manifest contract."), 11.0),
        (slide_terminal("Verification", "Validated against Atlassian's own manifest schema", manifest_text,
                        "@forge/manifest 13.10.0, FULL validation — the same package the Forge CLI uses."), 9.0),
        (slide_close(), 8.0),
    ]

    paths = []
    for i, (img, _) in enumerate(slides):
        path = os.path.join(OUT_DIR, f"slide{i:02d}.png")
        img.save(path)
        paths.append(path)

    # Encode each hold and each crossfade as its own segment, then concat the segments.
    # (A single concat-demuxer image list drifts by seconds; 11-input xfade needs too much
    # memory; segments are exact and cheap.)
    FPS = 30
    fade = 0.6
    fade_frames = int(fade * FPS)
    segments = []

    def encode(image_input: list[str], out_path: str):
        cmd = [
            "ffmpeg", "-y", *image_input,
            "-vf", f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,format=yuv420p",
            "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", out_path,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            print(result.stderr[-1200:])
            raise SystemExit(1)

    for i, path in enumerate(paths):
        hold = slides[i][1] - (fade if i < len(paths) - 1 else 0)
        seg = os.path.join(OUT_DIR, f"seg{i:02d}.mp4")
        encode(["-loop", "1", "-t", f"{hold:.3f}", "-i", path], seg)
        segments.append(seg)
        if i < len(paths) - 1:
            current = Image.open(path).convert("RGB")
            following = Image.open(paths[i + 1]).convert("RGB")
            for f in range(1, fade_frames + 1):
                Image.blend(current, following, f / (fade_frames + 1)).save(
                    os.path.join(OUT_DIR, f"fade{i:02d}_{f:02d}.png")
                )
            seg = os.path.join(OUT_DIR, f"seg{i:02d}fade.mp4")
            encode(["-framerate", str(FPS), "-i", os.path.join(OUT_DIR, f"fade{i:02d}_%02d.png")], seg)
            segments.append(seg)

    list_path = os.path.join(OUT_DIR, "concat.txt")
    with open(list_path, "w", encoding="utf-8") as handle:
        handle.write("\n".join(f"file '{s}'" for s in segments) + "\n")

    cmd = [
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_path,
        "-c", "copy", "-movflags", "+faststart", OUT,
    ]
    print("rendering", OUT)
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stderr[-1200:])
        raise SystemExit(1)
    total = sum(d for _, d in slides) - fade * (len(slides) - 1)
    print(f"done: {OUT} ({total:.1f}s)")


if __name__ == "__main__":
    main()
