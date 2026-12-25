# Nilgiri

A calm desktop theme for Ubuntu, named after the Blue Mountains of south India.
Window buttons sit on the left, the dock floats at the bottom, and everything
follows the Dark Style switch: apps, top bar, dock and wallpaper. It comes with
its own icons, the Inter typeface, and matching text editor and terminal colours.

![Nilgiri in light mode](docs/light.jpg)
![Nilgiri in dark mode](docs/dark.jpg)
![The overview with Nilgiri icons](docs/overview.jpg)

## Install

1. Download the zip from [Releases](https://github.com/ParthJohri/nilgiri-theme/releases) and extract it.
2. Open a terminal in the extracted folder and run:

   ```bash
   bash install.sh
   ```

It may offer to add GNOME's own "User Themes" extension with `apt`. That is the
only step that needs your password. Everything else stays in your home folder.

| Option | What it does |
| --- | --- |
| `--light` / `--dark` | Pick a mode instead of matching the current one |
| `--no-layout` | Keep your dock position and window button side |
| `--no-wallpaper` | Keep your wallpaper |
| `--no-icons` | Keep your icons |
| `--no-font` | Keep your font |
| `--uninstall` | Remove the theme and put your old settings back |

Reopen apps that were already running, and log out and back in once so the top
bar and dock pick everything up.

## Works on

| Ubuntu | GNOME |
| --- | --- |
| 24.04 LTS | 46 |
| 26.04 LTS | 50 |
| 26.10 | 51 |

Nilgiri does not replace Ubuntu's stylesheets. It layers a small set of rules on
top of them, so parts it does not mention keep working after an update.

## What it does not change

- Snap and Flatpak apps keep their own look, including Firefox and App Center.
- Brand icons such as Firefox, Thunderbird and LibreOffice keep their own artwork.
- The login screen stays as it is.
- Terminal colours are for Ptyxis, the terminal in Ubuntu 26.04 and later. If you
  have never opened it, open it once, then run the installer again.
- In high contrast mode on 26.04 and later, GTK 4 apps switch to the system's
  own style. The top bar and dock keep Nilgiri's colours.
- On Ubuntu 24.04, reopen apps after switching between light and dark.

GNOME does not officially support themes for its newer apps, so a future release
may need a fix here. Please open an issue with your Ubuntu version and a screenshot.

## Make it yours

Colours live in one file, `src/palette.json`. Edit it, then:

```bash
python3 build.py      # rebuilds themes/, and stops if text contrast gets too low
bash install.sh
```

`src/icons.py` draws the icons and `src/wallpaper.py` draws both wallpapers, if you
want to change those too.

## License

Theme and scripts: [GPL-3.0-or-later](LICENSE). Icons and wallpapers:
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The bundled
[Inter](https://github.com/rsms/inter) typeface keeps its own
[SIL Open Font License](fonts/Inter-LICENSE.txt).
