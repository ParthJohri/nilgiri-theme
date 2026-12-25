#!/usr/bin/env python3
"""Build the theme from src/ into themes/. Needs only Python 3.

  python3 build.py            write themes/
  python3 build.py --check    fail if themes/ is out of date (used by CI)
  python3 build.py --dist     also pack dist/nilgiri-theme-<version>.zip

Change any colour in src/palette.json, then run this again.
"""
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
PALETTE = json.loads((SRC / "palette.json").read_text())

# Text pairs that must stay readable (WCAG AA) and shapes that must stay visible.
CONTRAST = [
    ("window_fg", "window_bg", 4.5), ("window_fg", "view_bg", 4.5),
    ("window_fg", "sidebar_bg", 4.5), ("window_fg", "control_active", 4.5),
    ("muted_fg", "window_bg", 4.5), ("muted_fg", "sidebar_bg", 4.5),
    ("muted_fg", "popover_bg", 4.5),
    ("accent_fg", "accent_bg", 4.5), ("accent_fg", "accent_active", 4.5),
    ("accent_text", "window_bg", 4.5), ("accent_text", "popover_bg", 4.5),
    ("accent_fg", "destructive_bg", 4.5), ("destructive_text", "window_bg", 4.5),
    ("accent_fg", "success_bg", 4.5), ("success_text", "window_bg", 4.5),
    ("warning_fg", "warning_bg", 4.5), ("warning_text", "window_bg", 4.5),
    ("overview_fg", "overview_card", 4.5),
    ("code_fg", "view_bg", 7.0), ("code_fg", "code_select", 4.5), ("code_fg", "code_match", 4.5),
    ("code_comment", "view_bg", 4.5), ("code_string", "view_bg", 4.5), ("code_keyword", "view_bg", 4.5),
    ("code_constant", "view_bg", 4.5), ("code_type", "view_bg", 4.5), ("code_function", "view_bg", 4.5),
    ("code_special", "view_bg", 4.5), ("code_fg", "term_bg", 7.0),
    ("leaf_near", "headerbar_bg", 3.0), ("leaf_mid", "headerbar_bg", 3.0),
    ("leaf_far", "headerbar_bg", 3.0),
]


def luminance(hex_colour):
    channels = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def check_contrast():
    bad = []
    for mode in ("light", "dark"):
        for fg, bg, need in CONTRAST:
            got = contrast(PALETTE[mode][fg], PALETTE[mode][bg])
            if got < need:
                bad.append(f"{mode}: {fg} on {bg} is {got:.2f}:1, needs {need}:1")
    if bad:
        sys.exit("Colour contrast too low:\n  " + "\n  ".join(bad))


def fill(text, tokens, source):
    def sub(match):
        key = match.group(1)
        if key not in tokens:
            sys.exit(f"{source}: unknown token {{{{{key}}}}}")
        return tokens[key]
    return re.sub(r"\{\{([\w.]+)\}\}", sub, text)


def inline_vars(text, tokens):
    """Old GTK 4 has no CSS variables, so write each value in place."""
    return re.sub(r"var\(--nilgiri-([\w-]+)\)", lambda m: tokens[m.group(1).replace("-", "_")], text)


def tokens_for(mode):
    tokens = dict(PALETTE[mode])
    tokens.update({f"radius_{k}": v for k, v in PALETTE["radius"].items()})
    tokens.update(name=PALETTE["name"], version=PALETTE["version"], mode=mode,
                  adwaita3="gtk-contained-dark.css" if mode == "dark" else "gtk-contained.css",
                  default4="Default-dark.css" if mode == "dark" else "Default-light.css",
                  yaru_shell="Yaru-dark" if mode == "dark" else "Yaru",
                  shell_base="gnome-shell-dark.css" if mode == "dark" else "gnome-shell-light.css",
                  scheme="prefer-dark" if mode == "dark" else "default",
                  theme=theme_name(mode))
    return tokens


def theme_name(mode):
    return PALETTE["name"] + ("-Dark" if mode == "dark" else "")


def outputs():
    out = {}
    read = lambda name: (SRC / name).read_text()
    for mode in ("light", "dark"):
        t, base = tokens_for(mode), f"themes/{theme_name(mode)}"
        out[f"{base}/index.theme"] = fill(read("index.theme.in"), t, "index.theme.in")
        out[f"{base}/gtk-3.0/gtk.css"] = (
            fill(read("gtk3-colors.css.in"), t, "gtk3-colors.css.in") + "\n" + fill(read("gtk3-widgets.css.in"), t, "gtk3-widgets.css.in"))
        out[f"{base}/gtk-4.0/gtk.css"] = (
            fill(read("gtk4-plain.css.in"), t, "gtk4-plain.css.in"))
        out[f"{base}/gnome-shell/gnome-shell.css"] = fill(read("shell.css.in"), t, "shell.css.in")
        # GTK before 4.20 (Ubuntu 24.04) cannot switch light/dark inside one file.
        out[f"themes/apps/gtk-4.14-{mode}.css"] = (
            fill(read("app-colors-legacy.css.in"), t, "app-colors-legacy.css.in")
            + "\n" + inline_vars(read("app-widgets.css.in"), t))
        dark_mode = mode == "dark"
        t.update(scheme_id="nilgiri-dark" if dark_mode else "nilgiri", other_id="nilgiri" if dark_mode else "nilgiri-dark",
                 other_mode="light" if dark_mode else "dark", theme_label=PALETTE["name"] + (" Dark" if dark_mode else ""))
        out[f"themes/extras/text-editor/{t['scheme_id']}.xml"] = fill(read("editor.xml.in"), t, "editor.xml.in")
    light, dark = tokens_for("light"), tokens_for("dark")
    both = {"name": PALETTE["name"], **{f"light.{k}": v for k, v in light.items()}, **{f"dark.{k}": v for k, v in dark.items()}}
    out["themes/extras/terminal/nilgiri.palette"] = fill(read("terminal.palette.in"), both, "terminal.palette.in")
    body = read("app-colors.css.in")
    out["themes/apps/gtk-4.20.css"] = (
        fill(read("app-header.css.in"), light, "app-header.css.in")
        + "@media not (prefers-contrast: more) {\n" + fill(body, light, "app-colors.css.in") + "}\n\n"
        + "@media (prefers-color-scheme: dark) and (not (prefers-contrast: more)) {\n"
        + fill(body, dark, "app-colors.css.in") + "}\n\n"
        + "@media not (prefers-contrast: more) {\n"
        + fill(read("app-widgets.css.in"), light, "app-widgets.css.in") + "}\n")
    return out


def check_addon():
    """The add-on ships its settings in compiled form. Make sure they are current."""
    folder = ROOT / "extension" / "schemas"
    if not shutil.which("glib-compile-schemas"):
        return
    with tempfile.TemporaryDirectory() as fresh:
        subprocess.run(["glib-compile-schemas", "--strict", f"--targetdir={fresh}", folder], check=True)
        new = (pathlib.Path(fresh) / "gschemas.compiled").read_bytes()
    compiled = folder / "gschemas.compiled"
    if compiled.exists() and compiled.read_bytes() == new:
        return
    if "--check" in sys.argv:
        sys.exit("Out of date, run python3 build.py:\n  extension/schemas/gschemas.compiled")
    compiled.write_bytes(new)
    print("wrote", compiled.relative_to(ROOT))


def dist():
    """Pack the project as one zip that people can unpack and install from."""
    name = f"{PALETTE['name'].lower()}-theme-{PALETTE['version']}"
    target = ROOT / "dist" / f"{name}.zip"
    target.parent.mkdir(exist_ok=True)
    skip = {".git", "dist", "__pycache__"}
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(ROOT.rglob("*")):
            rel = path.relative_to(ROOT)
            if path.is_file() and not skip.intersection(rel.parts):
                entry = zipfile.ZipInfo.from_file(path, f"{name}/{rel}")
                entry.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(entry, path.read_bytes())
    print("wrote", target.relative_to(ROOT), target.stat().st_size // 1024, "KB")


def main():
    check_contrast()
    check_addon()
    stale = []
    for rel, text in outputs().items():
        path = ROOT / rel
        if "--check" in sys.argv:
            if not path.exists() or path.read_text() != text:
                stale.append(rel)
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        print("wrote", rel)
    if stale:
        sys.exit("Out of date, run python3 build.py:\n  " + "\n  ".join(stale))
    if "--dist" in sys.argv:
        dist()


if __name__ == "__main__":
    main()
