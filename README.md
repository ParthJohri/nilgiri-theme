# Nilgiri

A calm desktop theme for Ubuntu, named after the Blue Mountains of south India.
Window buttons sit on the left, a glass dock floats at the bottom, and when you
step away, the wallpaper takes off and flies over the real Nilgiri Hills.
Everything follows the Dark Style switch: apps, top bar, dock and wallpaper. It
comes with its own icons, the Inter typeface, and matching text editor and
terminal colours.

![Nilgiri in light mode](docs/light.jpg)
![Nilgiri in dark mode](docs/dark.jpg)
![The overview with Nilgiri icons](docs/overview.jpg)

## Screensavers

![Nilgiri Hills, Kanchenjunga, Coral Atolls and India at Night](docs/screensavers.jpg)

| Scene | What you see |
| --- | --- |
| Nilgiri Hills | Your wallpaper starts to move: along the edge of the hills at sunrise, above a sea of clouds |
| Kanchenjunga | First light on the third-highest mountain on Earth |
| Coral Atolls | Reefs, small clouds and glittering water in the Maldives |
| India at Night | City lights seen from space, until the sun comes up |

*All Flights* begins at the wallpaper and then travels from place to place. In dark
mode, the hills and Kanchenjunga start by moonlight and end at sunrise.

These are real places, made from satellite pictures and measured heights. The city
lights and the stars are where they really are. Clouds, waves and light are
simulated. Your graphics card draws every frame live, so the clouds are different
each time. On slower computers the picture gets softer, so that it still moves
smoothly.

The screensaver starts after 3 minutes, runs for 10, and then lets the
screen turn off and lock as usual. If screen lock is on, coming back after more
than 10 seconds asks for your password. It stays away while a film is playing,
while an app is in fullscreen, and in Power Saver mode.

## Glass

The dock, top bar, menus and notifications are panes of glass that soften and
bend what is behind them. A slider goes from solid to clear, and text stays
readable all the way. App windows stay solid, because GNOME does not let apps see
what is behind them.

Settings for both: open the **Extensions** app and pick *Nilgiri Glass and
Screensavers*, or run `gnome-extensions prefs nilgiri@parthjohri.github.io`.

## Install

1. Download [the latest zip](https://github.com/ParthJohri/nilgiri-theme/archive/refs/heads/main.zip) and extract it.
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
| `--no-glass` | Keep the dock, top bar and menus solid |
| `--no-screensaver` | Do not add the screensavers |
| `--uninstall` | Remove the theme and put your old settings back |

Reopen apps that were already running, and log out and back in once. The glass,
the screensavers and the new font appear after that.

## Works on

| Ubuntu | GNOME |
| --- | --- |
| 24.04 LTS | 46 |
| 26.04 LTS | 50 |
| 26.10 | 51 |

So far it has been checked on virtual desktops, not on a real graphics card. If the
glass or the screensavers stutter on your computer, please
[open an issue](https://github.com/ParthJohri/nilgiri-theme/issues) with your Ubuntu
version and graphics card. To install without them, run
`bash install.sh --no-glass --no-screensaver`.

Nilgiri does not replace Ubuntu's stylesheets. It layers a small set of rules on
top of them, so parts it does not mention keep working after an update.

Glass and screensavers need a working graphics driver, which nearly every
computer has. Virtual machines often do not. There they start switched off, and
the settings window lets you try them anyway.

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

`src/icons.py` draws the icons. The screensavers live in `extension/scenes/`: three
shaders, the maps of each place, and `flights.json` with the flight paths.
`src/wallpaper.py` draws both wallpapers from the first moment of the Nilgiri Hills.

## License

Theme, screensavers and scripts: [GPL-3.0-or-later](LICENSE). Icons, wallpapers and
the maps of the scenes: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The bundled [Inter](https://github.com/rsms/inter) typeface keeps its own
[SIL Open Font License](fonts/Inter-LICENSE.txt).

The scenes use public data from Copernicus Sentinel-2, USGS, NASA, NOAA, the Earth
Observation Group and the World Bank. [Full credits](extension/scenes/CREDITS.md).

The idea and direction are by Parth Johri, and the code was written with AI (Claude).
