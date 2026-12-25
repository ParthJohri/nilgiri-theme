#!/usr/bin/env bash
# Install and uninstall repeatedly in a throwaway GNOME session and check that
# every setting comes back exactly. Do not run this on a desktop you care about.
set -euo pipefail
cd "$(dirname "$0")/.."
rounds=${1:-5}
work=$(mktemp -d)
dconf dump / > "$work/before"
for i in $(seq "$rounds"); do
  mode=$([ $((i % 2)) -eq 0 ] && echo --dark || echo --light)
  bash install.sh --yes "$mode" > /dev/null
  [ "$(gsettings get org.gnome.desktop.wm.preferences button-layout)" = "'close,minimize,maximize:'" ]
  bash install.sh --yes > /dev/null      # installing twice must not lose the first backup
  sleep 2                             # let the desktop finish switching the add-on on
  bash install.sh --uninstall > /dev/null
  dconf dump / > "$work/after"
  diff "$work/before" "$work/after" > "$work/diff" || { echo "round $i $mode: settings differ"; cat "$work/diff"; exit 1; }
  for left in ~/.local/share/themes/Nilgiri ~/.local/share/icons/Nilgiri ~/.local/share/fonts/nilgiri \
    ~/.local/share/gtksourceview-5/styles/nilgiri.xml ~/.local/share/org.gnome.Ptyxis/palettes/nilgiri.palette ~/.local/share/nilgiri \
    ~/.local/share/gnome-shell/extensions/nilgiri@parthjohri.github.io ~/.config/gtk-4.0/nilgiri.css ~/.config/autostart/nilgiri-sync.desktop; do
    [ ! -e "$left" ] || { echo "round $i: left behind $left"; exit 1; }
  done
  echo "round $i $mode: clean"
done
