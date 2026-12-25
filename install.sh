#!/usr/bin/env bash
# Install, switch or remove the Nilgiri theme. Everything stays in your home
# folder; root is only used if you agree to let apt add one small extension.
set -euo pipefail

usage() {
  cat <<'TXT'
Usage: ./install.sh [options]

  (no options)     install and apply, matching your current light or dark mode
  --light          install and apply the light version
  --dark           install and apply the dark version
  --no-layout      keep your dock position and window button side
  --no-wallpaper   keep your wallpaper
  --no-icons       keep your icons
  --no-font        keep your font
  --yes            do not ask questions
  --uninstall      remove the theme and put your old settings back
  --help           show this help
TXT
}

HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
NAME=Nilgiri
ID=nilgiri
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
CONFIG=${XDG_CONFIG_HOME:-$HOME/.config}
STATE=$DATA/$ID
BACKUP=$STATE/settings-before.txt
APPLIED=$STATE/settings-applied.txt
GTK4=$CONFIG/gtk-4.0
AUTOSTART=$CONFIG/autostart/$ID-sync.desktop
EXT=user-theme@gnome-shell-extensions.gcampax.github.com

UI=org.gnome.desktop.interface
WM=org.gnome.desktop.wm.preferences
BG=org.gnome.desktop.background
SHELL_SCHEMA=org.gnome.shell
SHELL_THEME=org.gnome.shell.extensions.user-theme
DOCK=org.gnome.shell.extensions.dash-to-dock
EDITOR_APP=org.gnome.TextEditor
TERMINAL=org.gnome.Ptyxis

MODE=auto LAYOUT=1 WALLPAPER=1 ICONS=1 FONT=1 YES=0 ACTION=install
for arg in "$@"; do
  case $arg in
    --light) MODE=light ;;
    --dark) MODE=dark ;;
    --no-layout) LAYOUT=0 ;;
    --no-wallpaper) WALLPAPER=0 ;;
    --no-icons) ICONS=0 ;;
    --no-font) FONT=0 ;;
    --yes|-y) YES=1 ;;
    --uninstall) ACTION=uninstall ;;
    --help|-h) usage; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; usage >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "run this as your normal user, without sudo."
command -v gsettings >/dev/null || die "gsettings was not found. This theme is for the GNOME desktop."

# Whole-output match on purpose: "| grep -q" can fail at random under pipefail.
lists() { case $'\n'$1$'\n' in *$'\n'"$2"$'\n'*) return 0 ;; esac; return 1; }
has_key() { lists "$(gsettings list-keys "$1" 2>/dev/null || true)" "$2"; }

# Remember a setting once, before its first change, so --uninstall can restore it.
remember() {
  grep -qs -- "^$1 $2 " "$BACKUP" || printf '%s %s %s\n' "$1" "$2" "$(gsettings get "$1" "$2")" >> "$BACKUP"
}
change() {
  has_key "$1" "$2" || return 0
  remember "$1" "$2"
  gsettings set "$1" "$2" "$3"
  printf '%s %s %s\n' "$1" "$2" "$(gsettings get "$1" "$2")" >> "$APPLIED"
}
# Is the setting still what we made it? If you changed it since, we leave it alone.
still_ours() {
  local now applied
  now=$(gsettings get "$1" "$2")
  applied=$(grep -s -- "^$1 $2 " "$APPLIED" | tail -n1) || true
  [ "$now" = "${applied#"$1 $2 "}" ] || [ "$now" = "'$NAME'" ] || [ "$now" = "'$NAME-Dark'" ]
}

extension_present() {
  [ -d "/usr/share/gnome-shell/extensions/$EXT" ] || [ -d "$DATA/gnome-shell/extensions/$EXT" ]
}

ensure_extension() {
  extension_present && return 0
  local pkg=gnome-shell-extension-user-theme
  apt-cache show "$pkg" >/dev/null 2>&1 || pkg=gnome-shell-extensions
  say "The top bar and dock styling needs GNOME's own \"User Themes\" extension."
  if [ "$YES" -eq 0 ] && [ -t 0 ] && command -v apt-get >/dev/null; then
    read -r -p "Install it now with: sudo apt install $pkg ? [Y/n] " reply
    case ${reply:-y} in [Yy]*) sudo apt-get install -y "$pkg" || true ;; esac
  fi
  extension_present || { say "Skipped. Later, run: sudo apt install $pkg   then run ./install.sh again."; return 1; }
}

enable_extension() {
  local list
  list=$(gsettings get $SHELL_SCHEMA enabled-extensions)
  case $list in *"'$EXT'"*) return 0 ;; esac
  remember $SHELL_SCHEMA enabled-extensions
  case $list in
    "@as []"|"[]") list="['$EXT']" ;;
    *) list="${list%]}, '$EXT']" ;;
  esac
  gsettings set $SHELL_SCHEMA enabled-extensions "$list"
}

# GTK 4.20 (Ubuntu 25.10 and newer) switches light/dark inside one file.
modern_gtk4() {
  local version
  version=$(dpkg-query -W -f='${Version}' libgtk-4-1 2>/dev/null | sed 's/^[0-9]*://') || true
  [ -n "$version" ] || return 0
  [ "$(printf '4.20\n%s\n' "$version" | sort -V | head -n1)" = 4.20 ]
}

install_theme() {
  [ -d "$HERE/themes/$NAME" ] || die "themes/ is missing. Run: python3 build.py"
  mkdir -p "$STATE" "$DATA/themes" "$GTK4" "$CONFIG/autostart"

  if [ "$MODE" = auto ]; then
    MODE=light
    [ "$(gsettings get $UI color-scheme 2>/dev/null)" != "'prefer-dark'" ] || MODE=dark
  fi
  local theme=$NAME scheme=default
  if [ "$MODE" = dark ]; then theme=$NAME-Dark scheme=prefer-dark; fi

  say "Copying the theme into $DATA/themes"
  cp -r "$HERE/themes/$NAME" "$HERE/themes/$NAME-Dark" "$DATA/themes/"

  # GTK 4 and libadwaita apps read one stylesheet from ~/.config/gtk-4.0.
  # Only an @import line is added there, so your own gtk.css is kept.
  if modern_gtk4; then
    cp "$HERE/themes/apps/gtk-4.20.css" "$GTK4/$ID.css"
  else
    cp "$HERE"/themes/apps/gtk-4.14-{light,dark}.css "$STATE/"
    cp "$STATE/gtk-4.14-$MODE.css" "$GTK4/$ID.css"
  fi
  # A link here belongs to another theme: set it aside instead of writing into it.
  if [ -L "$GTK4/gtk.css" ]; then mv "$GTK4/gtk.css" "$GTK4/gtk.css.before-$ID"; fi
  touch "$GTK4/gtk.css"
  if ! grep -qF "@import url(\"$ID.css\");" "$GTK4/gtk.css"; then
    { printf '@import url("%s.css");\n' "$ID"; cat "$GTK4/gtk.css"; } > "$GTK4/gtk.css.new"
    mv "$GTK4/gtk.css.new" "$GTK4/gtk.css"
  fi

  if [ "$MODE" = dark ] || [ "$(gsettings get $UI color-scheme)" = "'prefer-dark'" ]; then
    change $UI color-scheme "$scheme"
  fi
  change $UI gtk-theme "$theme"
  change $UI accent-color blue

  if [ "$ICONS" -eq 1 ]; then
    mkdir -p "$DATA/icons"
    cp -r "$HERE/themes/icons/$NAME" "$DATA/icons/"
    change $UI icon-theme "$NAME"
  fi

  local newfont=0
  if [ "$FONT" -eq 1 ]; then
    [ -f "$DATA/fonts/$ID/InterVariable.ttf" ] || newfont=1
    mkdir -p "$DATA/fonts/$ID"
    cp "$HERE"/fonts/* "$DATA/fonts/$ID/"
    if command -v fc-cache >/dev/null; then fc-cache "$DATA/fonts/$ID" >/dev/null 2>&1 || true; fi
    change $UI font-name 'Inter Variable 11'
    change $WM titlebar-font 'Inter Variable Bold 11'
  fi

  # Matching colours inside the text editor and the terminal.
  mkdir -p "$DATA/gtksourceview-5/styles" "$DATA/$TERMINAL/palettes"
  cp "$HERE"/themes/extras/text-editor/*.xml "$DATA/gtksourceview-5/styles/"
  cp "$HERE/themes/extras/terminal/$ID.palette" "$DATA/$TERMINAL/palettes/"
  change $EDITOR_APP style-scheme "$ID"
  local profile
  profile=$(gsettings get $TERMINAL default-profile-uuid 2>/dev/null | tr -d "'") || true
  [ -z "$profile" ] || change "$TERMINAL.Profile:/org/gnome/Ptyxis/Profiles/$profile/" palette "$ID"

  if [ "$LAYOUT" -eq 1 ]; then
    change $WM button-layout 'close,minimize,maximize:'
    change $DOCK dock-position BOTTOM
    change $DOCK extend-height false
    change $DOCK show-apps-at-top true
  fi

  if [ "$WALLPAPER" -eq 1 ]; then
    mkdir -p "$DATA/backgrounds/$ID"
    cp "$HERE"/wallpapers/*.jpg "$DATA/backgrounds/$ID/"
    change $BG picture-options zoom
    change $BG picture-uri "file://$DATA/backgrounds/$ID/$ID-day.jpg"
    change $BG picture-uri-dark "file://$DATA/backgrounds/$ID/$ID-night.jpg"
  fi

  local relogin=0
  if ensure_extension; then
    lists "$(gnome-extensions list 2>/dev/null || true)" "$EXT" || relogin=1
    enable_extension
    change $SHELL_THEME name "$theme"
  fi

  # Small helper: keeps older apps and the top bar in step with the Dark Style switch.
  cp "$HERE/nilgiri-sync" "$STATE/nilgiri-sync"
  chmod +x "$STATE/nilgiri-sync"
  printf '[Desktop Entry]\nType=Application\nName=%s light and dark sync\nExec="%s"\nOnlyShowIn=GNOME;\nNoDisplay=true\n' \
    "$NAME" "$STATE/nilgiri-sync" > "$AUTOSTART"
  stop_sync
  setsid "$STATE/nilgiri-sync" >/dev/null 2>&1 < /dev/null &

  say ""
  say "$theme is on. Reopen any app that was already running."
  [ "$relogin$newfont" = 00 ] || say "Log out and back in once so the top bar and dock pick everything up."
  say "To undo everything: ./install.sh --uninstall"
}

stop_sync() {
  local pid
  if [ -s "$STATE/sync.pid" ]; then
    pid=$(cat "$STATE/sync.pid")
    if grep -qs nilgiri-sync "/proc/$pid/cmdline"; then kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true; fi
    rm -f "$STATE/sync.pid"
  fi
}

uninstall_theme() {
  stop_sync
  if [ -s "$BACKUP" ]; then
    say "Putting your old settings back"
    local schema key value
    while read -r schema key value; do
      has_key "$schema" "$key" || continue
      if [ "$schema $key" = "$SHELL_SCHEMA enabled-extensions" ]; then
        # Only take our extension back out; keep any you enabled since.
        local list
        list=$(gsettings get "$schema" "$key" | sed "s/, '$EXT'//; s/'$EXT', //; s/\['$EXT'\]/@as []/")
        gsettings reset "$schema" "$key"
        [ "$(gsettings get "$schema" "$key")" = "$list" ] || gsettings set "$schema" "$key" "$list"
        continue
      fi
      still_ours "$schema" "$key" || continue
      gsettings reset "$schema" "$key"
      [ "$(gsettings get "$schema" "$key")" = "$value" ] || gsettings set "$schema" "$key" "$value"
    done < "$BACKUP"
  fi
  if [ -f "$GTK4/gtk.css" ]; then
    sed -i "\|^@import url(\"$ID.css\");\$|d" "$GTK4/gtk.css"
    [ -s "$GTK4/gtk.css" ] || rm -f "$GTK4/gtk.css"
  fi
  if [ -L "$GTK4/gtk.css.before-$ID" ] && [ ! -e "$GTK4/gtk.css" ]; then mv "$GTK4/gtk.css.before-$ID" "$GTK4/gtk.css"; fi
  rm -f "$GTK4/$ID.css" "$AUTOSTART" "$DATA/gtksourceview-5/styles/$ID.xml" "$DATA/gtksourceview-5/styles/$ID-dark.xml" \
    "$DATA/$TERMINAL/palettes/$ID.palette"
  rm -rf "${DATA:?}/themes/$NAME" "${DATA:?}/themes/$NAME-Dark" "${DATA:?}/icons/$NAME" "${DATA:?}/fonts/$ID" \
    "${DATA:?}/backgrounds/$ID" "${DATA:?}/$ID"
  say "$NAME is removed. Reopen any app that was already running."
}

case $ACTION in
  install) install_theme ;;
  uninstall) uninstall_theme ;;
esac
