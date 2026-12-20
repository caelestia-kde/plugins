# Vesktop theme sync

Keeps a Midnight-based Vesktop / Vencord theme in step with the Caelestia colour scheme. When the scheme changes (for example when the wallpaper cycles), the plugin rewrites `caelestia.theme.css` in the Discord client's themes folder and the client reloads it.

## Setup

1. Enable the plugin.
2. In Vesktop open Settings > Vencord Settings > Themes and turn on `Midnight (Caelestia)`. If the themes folder does not exist yet, use "Open Themes Folder" there once so it gets created.
3. Pick your client under the plugin's settings (Vesktop, Flatpak, Vencord or Equibop), or set a folder override. It may also work with other clients that load CSS themes, such as BetterDiscord, but that has not been verified.

## Settings

- **Sync the theme** - off stops rewriting the theme file; the last generated one stays in place. Turning it back on rewrites the file straight away.
- **Client** - which client's themes folder to write to: Vesktop, Flatpak (the Vesktop Flatpak), Vencord or Equibop.
- **Themes folder** - writes the theme here instead of the client's usual folder. Leave empty to use the client setting.
- **Default status colours** - on (default) leaves online / idle / do not disturb / streaming at Discord's own colours. Off colours them from the scheme.
- **Base CSS** - your own copy of the theme's options (fonts, gaps, animations). Everything from the `/* color options */` comment onward is replaced with generated colours; everything above is kept. Leave empty to use the bundled base.

Changing the client, the themes folder or the on/off switch rewrites the file without waiting for the next colour change. If the base CSS cannot be read, nothing is written until it can.

## Tests

The colour maths and CSS assembly live in `ThemeBuilder.js` and have no Qt dependency. Run the tests with:

```
node --test plugins/vesktop-theme-sync/tests/*.test.mjs
```

## How the colours are chosen

Text, background and border colours come from the shell's Material palette (`onSurface`, `surfaceContainer*`, `outline`). The accent colours use `primary` for blue, `error` for red, `secondary` for green and `tertiary` for yellow and purple, each with four darker shades. Accents are lifted to a minimum lightness so buttons stay readable. The Midnight base is dark-themed, so a light scheme may look off.

## Credits

The bundled base CSS is the options part of the Midnight (Caelestia) theme, based on [midnight-discord](https://github.com/refact0r/midnight-discord) ([MIT licensed](THIRD-PARTY-NOTICES.md)) by refact0r, esme and anubis. It still imports Midnight's stylesheet from its hosted URL.
