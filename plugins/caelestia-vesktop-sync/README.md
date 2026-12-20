# Vesktop theme sync

Keeps a Midnight-based Vesktop / Vencord theme in step with the Caelestia colour scheme. When the scheme changes (for example when the wallpaper cycles), the plugin rewrites `caelestia.theme.css` in the Discord client's themes folder and the client reloads it.

## Setup

1. Enable the plugin.
2. In Vesktop open Settings > Vencord Settings > Themes and turn on `Midnight (Caelestia)`. If the themes folder does not exist yet, use "Open Themes Folder" there once so it gets created.
3. Pick your client under the plugin's settings (Vesktop, Vesktop Flatpak, Vencord or Equibop), or set a folder override. (This should theoretically also work with BetterDiscord or other CSS based theme clients but I that wasn't yet verified)

## Settings

- **Discord client / Themes folder override** - where the theme file is written.
- **Keep Discord status colours** - on (default) leaves online / idle / do not disturb / streaming at Discord's own colours.
- **Custom base CSS** - your own copy of the theme's options (fonts, gaps, animations). Everything from the `/* color options */` comment onward is replaced with generated colours; everything above is kept. Leave empty to use the bundled base.

## How the colours are chosen

Text, background and border colours come from the shell's Material palette (`onSurface`, `surfaceContainer*`, `outline`). The accent colours use `primary` for blue, `error` for red, `secondary` for green and `tertiary` for yellow and purple, each with four darker shades. Accents are lifted to a minimum lightness so buttons stay readable. The Midnight base is dark-themed, so a light scheme may look off.

## Credits

The bundled base CSS is the options part of the Midnight (Caelestia) theme, based on [midnight-discord](https://github.com/refact0r/midnight-discord) ([MIT licensed](THIRD-PARTY-NOTICES.md)) by refact0r, esme and anubis. It still imports Midnight's stylesheet from its hosted URL.
