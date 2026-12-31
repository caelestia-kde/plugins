# Wallpaper ASCII

Renders the current wallpaper as monospace ASCII characters on the desktop: every
character cell of the art is one averaged patch of the wallpaper, tinted with that
patch's own colour (or with one colour of your choice), so the desktop ends up
looking like a terminal printout of the picture behind it.

Still images, GIFs and videos all work: the art follows along frame by frame.

![The wallpaper as ASCII art](screenshot.jpg)

The art follows the wallpaper: dark clouds become dense characters, the bright
nebula core becomes the light end of the ramp, and individual stars survive as
sparse bright cells. It re-samples automatically whenever the wallpaper changes,
and for animated wallpapers it keeps sampling while they play.

## How it works

The widget takes the wallpaper layer the shell is already drawing (picture, GIF
or video) as a texture and turns it into characters with two small fragment
shaders:

1. `shaders/cells.frag` averages the wallpaper into one pixel per character cell.
2. `shaders/ascii.frag` picks a character for each cell's brightness from a glyph
   atlas and tints it.

No helper process, no temporary files and no JavaScript per frame.

Where the picture comes from depends on the shell's **Wallpaper engine** setting:

- **Quickshell** - the shell draws the wallpaper and the widget reads that layer,
  so nothing is decoded twice.
- **skwd / Plasma** (also what **Auto** picks when skwd is installed) - the shell
  cannot see that wallpaper, so the widget loads the file itself. Videos are then
  decoded a second time and are not frame-synced with the real wallpaper.

## Requirements

- Caelestia shell 2.6.3 or newer, with desktop widgets enabled.

## Building the shaders

The widget loads the compiled `.qsb` files. They are not part of a plugin
branch: CI on `main` compiles every `.frag` with `pyside6-qsb --qt6`, and the
index job commits the results next to `index.json`, so a branch picks them up
when it merges `main`. Locally, after editing a `.frag`, rebuild with Qt
Shader Tools:

```sh
for f in shaders/*.frag; do qsb --qt6 -o "$f.qsb" "$f"; done
```

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Columns | 200 | Character columns; rows follow the screen height, so this is the resolution knob (40–1000). |
| Font | *(system monospace)* | Monospace font for the art. |
| Characters | `@%#*+=-:. ` | The ramp from darkest to lightest. More characters, finer detail. |
| Invert ramp | off | Bright areas get the dense characters instead of the dark ones. |
| Hide wallpaper | off | Hides the wallpaper behind the glyphs, leaving dark gaps between characters; off shows the wallpaper through them. |
| Color mode | Original | **Original** tints each character with the wallpaper's colour; **Mono** paints the whole ramp with one colour; **1-bit** keeps two characters and a brightness cut. |
| Mono color | *(theme text colour)* | Hex colour for Mono and 1-bit, e.g. `#ff8800`. |
| 1-bit cut | 50 | Brightness (0–100) at which 1-bit mode switches to the light character. |

Settings changes take effect immediately (the plugin reloads itself).

## Performance notes

The work is done per screen pixel on the GPU, so the number of columns has little
effect on cost.

## Install

Copy this folder to `~/.config/caelestia/plugins/wallpaper-ascii/`, enable it in
Nexus → Plugins and grant its capabilities (`background`, `files:read`). Or contribute it to the community store: copy the folder into
`plugins/` of [caelestia-kde-plugins](https://github.com/caelestia-kde-plugins)
and open a pull request; it passes `scripts/validate.py` and
`scripts/check_safety.py` as-is.

## Limits

- The shell has no plugin API for the wallpaper layer, so the widget finds it in
  the desktop window's item tree. A shell update that restructures that window
  can break this.
- The ramp's characters should exist in the chosen font; ASCII and the common
  block characters (`█▓▒░`) are safe, anything exotic will show as tofu.
