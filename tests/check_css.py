#!/usr/bin/env python3
"""Ask GTK itself to parse the built stylesheets and report anything it rejects.

  python3 tests/check_css.py 3     needs gir1.2-gtk-3.0
  python3 tests/check_css.py 4     needs gir1.2-gtk-4.0
"""
import pathlib
import sys

import gi

MAJOR = sys.argv[1] if len(sys.argv) > 1 else "4"
gi.require_version("Gtk", f"{MAJOR}.0")
from gi.repository import Gtk  # noqa: E402

THEMES = pathlib.Path(__file__).resolve().parent.parent / "themes"
problems = []


def on_error(_provider, section, error):
    if MAJOR == "4":
        line = section.get_start_location().lines + 1
        source = section.get_file()
    else:
        line = section.get_start_line() + 1
        source = section.get_file()
    name = source.get_uri() if source else "?"
    if "resource:///" not in name:  # skip the toolkit's own stylesheet
        problems.append(f"{name.split('/themes/')[-1]}:{line}: {error.message}")


def parse(path):
    provider = Gtk.CssProvider()
    provider.connect("parsing-error", on_error)
    try:
        provider.load_from_path(str(path))
    except Exception as exc:  # GTK 3 also raises on the first error
        problems.append(f"{path}: {exc}")
    print("parsed", path.relative_to(THEMES))


version = (Gtk.get_major_version(), Gtk.get_minor_version())
for path in sorted(THEMES.glob(f"*/gtk-{MAJOR}.0/gtk.css")):
    parse(path)
if MAJOR == "4":
    files = ["gtk-4.20.css"] if version >= (4, 20) else ["gtk-4.14-light.css", "gtk-4.14-dark.css"]
    for name in files:
        parse(THEMES / "apps" / name)
print("GTK", ".".join(map(str, version)), "-", len(problems), "problem(s)")
print("\n".join(sorted(set(problems))))
sys.exit(1 if problems else 0)
