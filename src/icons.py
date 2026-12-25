#!/usr/bin/env python3
"""Draw the Nilgiri icons (app tiles, folders, trash, app grid) as SVG files.

Needs only Python 3. Every icon is drawn here from simple shapes; brand icons
such as Firefox or LibreOffice are left alone and keep their own artwork.
  python3 src/icons.py
"""
import pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "themes" / "icons" / "Nilgiri"

# Tile colours, top to bottom.
MIST = ("#FFFFFF", "#E1E8F2")
RIDGE = ("#5B97DB", "#2A64A9")
TEA = ("#4FB08A", "#22704F")
LAGOON = ("#45AEB4", "#1D6E7C")
NIGHT = ("#3A475F", "#171E2C")
SLATE = ("#93A4C0", "#586886")
MARIGOLD = ("#F3BD57", "#D0841D")
LATERITE = ("#E27C62", "#AD3F2D")
KURINJI = ("#8E8EE0", "#504FA8")
INK, BLUE, GREEN, CLAY, GOLD = "#2B3650", "#2F6DB5", "#2F8A63", "#C24A36", "#E3A02F"


def svg(body, defs="", size=64):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}">'
            f"<defs>{defs}</defs>{body}</svg>\n")


def gradient(name, colours):
    return (f'<linearGradient id="{name}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{colours[0]}"/>'
            f'<stop offset="1" stop-color="{colours[1]}"/></linearGradient>')


def tile(colours, glyph, defs=""):
    light = colours is MIST
    rim = "#FFFFFF"
    edge = "#1B2A45" if light else "#0B1220"
    defs = gradient("t", colours) + (
        f'<linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{rim}" stop-opacity=".55"/>'
        f'<stop offset=".45" stop-color="{rim}" stop-opacity=".06"/><stop offset="1" stop-color="{rim}" stop-opacity="0"/></linearGradient>') + defs
    return svg(
        f'<rect x="5" y="6.2" width="54" height="54" rx="14.5" fill="{edge}" opacity=".20"/>'
        f'<rect x="5" y="5" width="54" height="54" rx="14.5" fill="url(#t)"/>'
        f"{glyph}"
        f'<rect x="5.6" y="5.6" width="52.8" height="52.8" rx="13.9" fill="none" stroke="url(#r)" stroke-width="1.2"/>'
        f'<rect x="5.25" y="5.25" width="53.5" height="53.5" rx="14.25" fill="none" stroke="{edge}" stroke-opacity="{".16" if light else ".22"}" stroke-width=".5"/>', defs)


def line(points, colour="#FFFFFF", width=3.6, extra=""):
    return (f'<path d="{points}" fill="none" stroke="{colour}" stroke-width="{width}" '
            f'stroke-linecap="round" stroke-linejoin="round" {extra}/>')


def dot(x, y, r, colour="#FFFFFF", extra=""):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{colour}" {extra}/>'


def box(x, y, w, h, r, colour="#FFFFFF", extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{colour}" {extra}/>'


def shape(d, colour="#FFFFFF", extra=""):
    return f'<path d="{d}" fill="{colour}" {extra}/>'


def leaf(x, y, w, colour):
    """The same leaf as the window buttons: two round corners, two sharp ones."""
    big, small = w * 0.68, w * 0.16
    return (f'<path fill="{colour}" d="M{x + big} {y} H{x + w - small} Q{x + w} {y} {x + w} {y + small} V{y + w - big} '
            f'Q{x + w} {y + w} {x + w - big} {y + w} H{x + small} Q{x} {y + w} {x} {y + w - small} V{y + big} Q{x} {y} {x + big} {y} Z"/>')


SCENE = ('<clipPath id="c"><rect x="5" y="5" width="54" height="54" rx="14.5"/></clipPath>')

APPS = {
    "files": (RIDGE, shape("M16 24a4 4 0 0 1 4-4h7.2a4 4 0 0 1 2.9 1.2l2.3 2.3H44a4 4 0 0 1 4 4V41a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4Z", "#FFFFFF", 'opacity=".55"')
              + shape("M16 33.5C21.500 29.200 27 29.200 32.500 31.800S43 34.800 48 31V41a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4Z"),
              "org.gnome.Nautilus system-file-manager nautilus file-manager filemanager-app org.gnome.Files"),
    "text": (MIST, line("M17.500 20.500H39M17.500 28.500H45M17.500 36.500H31M17.500 44.500H26", "#A9B7CD", 3.4)
             + '<g transform="rotate(45 41 40)">' + box(38, 24.500, 6.600, 20, 1.6, GOLD) + box(38, 24.500, 6.600, 4.200, 1.6, CLAY)
             + shape("M38 44.500h6.600l-3.300 6.200Z", INK) + "</g>",
             "org.gnome.TextEditor org.gnome.gedit gedit accessories-text-editor text-editor org.gnome.Gedit"),
    "calculator": (TEA, box(31.3, 14, 1.4, 36, 0.7, "#FFFFFF", 'opacity=".28"') + box(14, 31.3, 36, 1.4, 0.7, "#FFFFFF", 'opacity=".28"')
                   + line("M22 17v10M17 22h10M37 22h10M18.500 38.500l7 7M25.500 38.500l-7 7M37 39.200h10M37 44.800h10", width=3.4),
                   "org.gnome.Calculator gnome-calculator accessories-calculator calculator-app"),
    "terminal": (NIGHT, line("M18 22.500l9 9-9 9", "#7FD6AC", 4.2) + line("M32 41.500h13", "#FFFFFF", 4.2),
                 "org.gnome.Ptyxis org.gnome.Terminal org.gnome.Console utilities-terminal gnome-terminal terminal-app bash"),
    "settings": (SLATE, line("M17 21.500h30M17 32h30M17 42.500h30", "#FFFFFF", 3.2, 'opacity=".5"')
                 + dot(25, 21.500, 4.8) + dot(39.500, 32, 4.8) + dot(29, 42.500, 4.8),
                 "org.gnome.Settings gnome-control-center preferences-system preferences-desktop"),
    "software": (MARIGOLD, line("M32 17v16.500M24.500 27l7.500 7.500 7.500-7.500", width=4) + line("M18 36.500V41a5 5 0 0 0 5 5h18a5 5 0 0 0 5-5v-4.500", width=4),
                 "org.gnome.Software system-software-install app-center software-store"),
    "calendar": (MIST, box(14, 17, 36, 5, 2.500, BLUE) + "".join(
        dot(18.500 + 9 * c, 29.500 + 8 * r, 2.3, "#A9B7CD") for r in range(3) for c in range(4) if (r, c) != (1, 2))
        + leaf(32.200, 33.200, 8.600, CLAY) + line("M23 12.500v6M41 12.500v6", INK, 3.2),
        "org.gnome.Calendar office-calendar gnome-calendar calendar-app"),
    "clocks": (NIGHT, f'<circle cx="32" cy="32" r="15.500" fill="none" stroke="#FFFFFF" stroke-width="3.2"/>'
               + line("M32 22.500V32l6.200 4", "#7FD6AC", 3.6), "org.gnome.clocks org.gnome.Clocks gnome-clocks clock-app preferences-system-time"),
    "images": (("#A9CBEE", "#F6E7D8"), '<g clip-path="url(#c)">' + dot(43, 21, 5.500, "#FFF6E3")
               + shape("M5 36c8-9 15-9 23-3s18 5 31-6v34H5Z", "#7FA6D6") + shape("M5 45c10-7 19-6 29-1s16 4 25-3v20H5Z", "#3F73B0")
               + shape("M5 53c12-6 24-6 34-2s14 2 20 0v10H5Z", "#1F5B58") + "</g>",
               "org.gnome.Loupe org.gnome.eog eog eom image-viewer-app multimedia-photo-viewer image-viewer org.gnome.Photos gnome-photos", SCENE),
    "documents": (LATERITE, shape("M20 18a4 4 0 0 1 4-4h11l9 9v23a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4Z") + shape("M35 14l9 9h-6a3 3 0 0 1-3-3Z", "#F0B8AB")
                  + line("M26 30h12M26 36h12M26 42h7", "#D9705A", 2.8), "org.gnome.Papers org.gnome.Evince evince papers docviewer-app"),
    "videos": (KURINJI, shape("M25 21.800c0-2.500 2.700-4 4.800-2.700l15 9.600c1.900 1.200 1.900 4 0 5.200l-15 9.600c-2.100 1.300-4.800-.2-4.800-2.700Z"),
               "org.gnome.Showtime org.gnome.Totem totem multimedia-video-player mediaplayer-app"),
    "music": (LAGOON, line("M18 28v8M25 21v22M32 26v12M39 18v28M46 27v10", width=4),
              "org.gnome.Rhythmbox3 org.gnome.Rhythmbox rhythmbox org.gnome.Music gnome-music multimedia-audio-player music-app org.gnome.Decibels"),
    "camera": (SLATE, dot(32, 32, 15.500, "#FFFFFF", 'opacity=".25"') + '<circle cx="32" cy="32" r="12.500" fill="none" stroke="#FFFFFF" stroke-width="3.4"/>'
               + dot(32, 32, 5.200) + dot(48.500, 16.500, 2.4, "#7FD6AC"), "org.gnome.Snapshot org.gnome.Cheese cheese camera-app accessories-camera"),
    "monitor": (NIGHT, shape("M14 40l8-9 7 6 9-14 6 8 6-4v17H14Z", "#7FD6AC", 'opacity=".22"') + line("M14 40l8-9 7 6 9-14 6 8 6-4", "#7FD6AC", 3.4)
                + line("M14 47.500h36", "#FFFFFF", 2.4, 'opacity=".45"'), "net.nokyan.Resources org.gnome.SystemMonitor gnome-system-monitor utilities-system-monitor org.gnome.Usage"),
    "disks": (SLATE, box(15, 21, 34, 22, 5) + line("M21 36.500h12", "#8A9BB8", 3) + dot(42, 36.500, 2.5, GREEN) + line("M21 28h22", "#D3DBE8", 2.4),
              "org.gnome.DiskUtility org.gnome.Disks gnome-disks disk-utility-app gparted"),
    "usage": (MIST, "".join(f'<circle cx="32" cy="32" r="12.500" fill="none" stroke="{c}" stroke-width="8" stroke-dasharray="{a} 78.540" stroke-dashoffset="{-o}" transform="rotate(-90 32 32)"/>'
                            for c, a, o in ((BLUE, 36, 0), (GREEN, 22, 38), (GOLD, 14.500, 62))), "org.gnome.baobab baobab disk-usage-app"),
    "characters": (MARIGOLD, dot(25, 27, 2.8) + dot(39, 27, 2.8) + line("M22.500 36c4.500 7 14.500 7 19 0", width=3.6)
                   + '<circle cx="32" cy="32" r="16" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".9"/>',
                   "org.gnome.Characters gnome-characters accessories-character-map"),
    "fonts": (MIST, line("M20.500 43L32 18l11.500 25M24.700 34.500h14.600", INK, 4) + line("M18 49.500h28", CLAY, 2.8), "org.gnome.font-viewer preferences-desktop-font gnome-font-viewer"),
    "logs": (MIST, "".join(dot(19.500, y, 2.6, c) + line(f"M27 {y}h{w}", "#A9B7CD", 3.2) for y, w, c in ((20, 18, GREEN), (28, 14, GREEN), (36, 18, GOLD), (44, 11, CLAY))),
             "org.gnome.Logs gnome-logs logviewer log-viewer-app utilities-log-viewer"),
    "keys": (TEA, '<circle cx="24.500" cy="26.500" r="7.500" fill="none" stroke="#FFFFFF" stroke-width="4"/>' + line("M30 32l15.500 15.500M40 42l4.500-4.500", width=4),
             "org.gnome.seahorse.Application seahorse passwords-app"),
    "help": (RIDGE, line("M25 25.500c0-9.500 14.500-9 14.500-.5 0 6-7.500 6-7.500 12", width=4.2) + dot(32, 45.500, 2.7), "org.gnome.Yelp gnome-help help-browser help-app yelp system-help"),
    "power": (TEA, shape("M35.500 13.500 20.500 34.500h9.700L27.500 50.500l16-22h-10Z", "#FFFFFF", 'stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"'),
              "org.gnome.PowerStats power-statistics gnome-power-statistics"),
    "updates": (RIDGE, line("M46 32a14 14 0 1 1-4.200-10", width=4) + line("M43.500 13.500v9.500H34", width=4), "system-software-update update-manager software-properties software-properties-gtk software-update-available"),
    "extensions": (KURINJI, shape("M18 24a3.500 3.500 0 0 1 3.500-3.500H27a5 5 0 1 1 9.500 0h5.500A3.500 3.500 0 0 1 45.500 24v5.500a5 5 0 1 1 0 9.500v5.500A3.500 3.500 0 0 1 42 48H21.500a3.500 3.500 0 0 1-3.500-3.500V39a5 5 0 1 0 0-9.500Z"),
                   "org.gnome.Extensions org.gnome.Shell.Extensions com.mattjakeman.ExtensionManager extensions"),
    "tweaks": (LAGOON, line("M21.500 17v30M32 17v30M42.500 17v30", "#FFFFFF", 3.2, 'opacity=".5"') + dot(21.500, 39, 4.8) + dot(32, 25, 4.8) + dot(42.500, 35, 4.8),
               "org.gnome.tweaks org.gnome.Tweaks gnome-tweak-tool"),
    "weather": (SLATE, shape("M23 37a7.500 7.500 0 0 1 .6-15 10.500 10.500 0 0 1 20 2.200A6.500 6.500 0 0 1 43 37Z") + line("M24 42.500l-2 5M33 42.500l-2 5M42 42.500l-2 5", "#CFE3FA", 3.2),
                "org.gnome.Weather org.gnome.Weather.Application gnome-weather"),
    "scanner": (MIST, box(18, 14, 28, 36, 4, "#FFFFFF", 'stroke="#C3CEDF" stroke-width="1.6"') + line("M24 22h16M24 28h11M24 43h13", "#C3CEDF", 2.8) + line("M13 35.500h38", BLUE, 3.4),
                "org.gnome.SimpleScan simple-scan scanner"),
    "archive": (MARIGOLD, box(15, 23, 34, 24, 4) + box(13, 16, 38, 9.500, 3) + box(28.500, 16, 7, 16, 1.500, "#E0A03A") + line("M15 25.500h34", "#E0A03A", 1.6),
                "org.gnome.FileRoller org.gnome.ArchiveManager file-roller"),
    "contacts": (RIDGE, dot(32, 25, 7.500) + shape("M17.500 46.500c0-8.500 6.500-12.500 14.500-12.500s14.500 4 14.500 12.500a2 2 0 0 1-2 2h-25a2 2 0 0 1-2-2Z"), "org.gnome.Contacts gnome-contacts office-address-book address-book-app"),
    "maps": (TEA, shape("M32 49C24 39.500 20 33.500 20 27.500a12 12 0 0 1 24 0C44 33.500 40 39.500 32 49Z") + dot(32, 27.500, 4.8, GREEN), "org.gnome.Maps gnome-maps maps-app"),
    "language": (LAGOON, '<circle cx="32" cy="32" r="14.500" fill="none" stroke="#FFFFFF" stroke-width="3.2"/><ellipse cx="32" cy="32" rx="6.500" ry="14.500" fill="none" stroke="#FFFFFF" stroke-width="2.8"/>'
                 + line("M18 32h28", width=2.8), "preferences-desktop-locale language-selector config-language"),
    "keyboard": (SLATE, box(13, 21, 38, 22, 4.500) + "".join(box(17 + 6.300 * c, 25.200, 3.900, 3.600, 1, "#7C8DAC") for c in range(5)) + "".join(box(17 + 6.300 * c, 30.900, 3.900, 3.600, 1, "#7C8DAC") for c in range(5))
                 + box(23.300, 36.600, 16.500, 3.300, 1.200, "#7C8DAC"), "org.gnome.Tecla input-keyboard-app preferences-desktop-keyboard"),
    "backups": (NIGHT, line("M18 32a14 14 0 1 0 4.200-10", width=3.8) + line("M20.500 13.500v9.500H30", width=3.8) + line("M32 24.500V32l5 3.500", "#7FD6AC", 3.4), "org.gnome.DejaDup deja-dup backups-app"),
}

FOLDER_DEFS = gradient("b", ("#2F6BB0", "#275B98")) + gradient("m", ("#5C96D8", "#4A84C6")) + gradient("f", ("#97C2EE", "#639CDA"))
FOLDER = ('<path d="M6 17a6 6 0 0 1 6-6h12.500a6 6 0 0 1 4.200 1.700L32 16h20a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6Z" fill="#0B1220" opacity=".18" transform="translate(0 1.200)"/>'
          '<path d="M6 17a6 6 0 0 1 6-6h12.500a6 6 0 0 1 4.200 1.700L32 16h20a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6Z" fill="url(#b)"/>'
          '<path d="M6 25.500c9 1.500 15-3 25-3.500s18 3.500 27 1V48a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6Z" fill="url(#m)"/>'
          '<path d="M6 30.500c9-5 17-4.500 26-1.500s17 3 26-1.500V48a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6Z" fill="url(#f)"/>'
          '<path d="M6 30.500c9-5 17-4.500 26-1.500s17 3 26-1.500" fill="none" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1"/>')
MARK = "#2A5F9E"


def folder(glyph=""):
    return svg(FOLDER + (f'<g opacity=".85">{glyph}</g>' if glyph else ""), FOLDER_DEFS)


PLACES = {
    "folder inode-directory folder-drag-accept folder-visiting stock_folder": "",
    "folder-documents": line("M26 37.500h12M26 42h12M26 46.500h7", MARK, 2.4),
    "folder-download folder-downloads": line("M32 35.500v11M27.300 42l4.700 4.700 4.700-4.700", MARK, 2.8),
    "folder-music": line("M25 39v5M29.700 36v11M34.300 38v7M39 35.500v12", MARK, 2.6),
    "folder-pictures": '<circle cx="38" cy="37.500" r="2.300" fill="%s"/>' % MARK + shape("M22.500 48.500l6.500-9 5 6 2.500-2.500 5 5.500Z", MARK, f'stroke="{MARK}" stroke-width="1.6" stroke-linejoin="round"'),
    "folder-videos": shape("M28.500 36.500l9.500 5.500-9.500 5.500Z", MARK, f'stroke="{MARK}" stroke-width="2" stroke-linejoin="round"'),
    "folder-templates": line("M25.500 36h13v12h-13Z", MARK, 2.4, 'stroke-dasharray="3 3.200"'),
    "folder-publicshare folder-remote network-workgroup": dot(27, 42, 2.8, MARK) + dot(37.500, 37, 2.8, MARK) + dot(37.500, 47, 2.8, MARK) + line("M27 42l10.500-5M27 42l10.500 5", MARK, 2),
    "user-desktop": line("M24 36h16v9H24ZM32 45v3.500M28 48.500h8", MARK, 2.4),
    "user-home folder-home": line("M25 42.500l7-6.500 7 6.500M27.500 41v7.500h9V41", MARK, 2.5),
    "folder-open": "",
}

TRASH_BODY = line("M17.500 22.500h29", "#7D8DA8", 3.8) + line("M27 22.500v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3", "#7D8DA8", 3.2)
TRASH_CAN = shape("M20 27h24l-1.800 18.300a4 4 0 0 1-4 3.700H25.800a4 4 0 0 1-4-3.700Z", "#B4C0D3") + line("M28 32.500l.6 11M36 32.500l-.6 11", "#FFFFFF", 2.6)


def write(folder_name, names, text):
    target = OUT / folder_name
    target.mkdir(parents=True, exist_ok=True)
    for name in names.split():
        (target / f"{name}.svg").write_text(text)


def main():
    for entry in APPS.values():
        colours, glyph, names, *defs = entry
        write("scalable/apps", names, tile(colours, glyph, defs[0] if defs else ""))
    for names, glyph in PLACES.items():
        write("scalable/places", names, folder(glyph))
    write("scalable/places", "user-trash", tile(MIST, TRASH_BODY + TRASH_CAN))
    full = '<g transform="rotate(-18 27 20)">' + leaf(22, 14, 9, GREEN) + "</g>" + '<g transform="rotate(14 37 19)">' + leaf(33, 13, 8, "#5DAE88") + "</g>"
    write("scalable/places", "user-trash-full", tile(MIST, full + line("M17.500 24.500h29", "#7D8DA8", 3.8) + TRASH_CAN))
    grid = "".join(leaf(1.200 + 4.900 * c, 1.200 + 4.900 * r, 3.800, "#2e3436") for r in range(3) for c in range(3))
    write("scalable/actions", "view-app-grid-ubuntu-symbolic view-app-grid-symbolic view-app-grid-user-symbolic", svg(grid, size=16))
    (OUT / "index.theme").write_text(
        "[Icon Theme]\nName=Nilgiri\nComment=App tiles and folders for the Nilgiri theme\n"
        "Inherits=Yaru-blue,Yaru,Adwaita,hicolor\nExample=folder\n"
        "Directories=scalable/apps,scalable/places,scalable/actions\n\n"
        + "\n".join(f"[scalable/{d}]\nContext={c}\nSize=64\nMinSize=8\nMaxSize=512\nType=Scalable\n"
                    for d, c in (("apps", "Applications"), ("places", "Places"), ("actions", "Actions"))))
    print("wrote", sum(1 for _ in OUT.rglob("*.svg")), "icons")


if __name__ == "__main__":
    main()
