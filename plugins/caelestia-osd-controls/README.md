# Caelestia OSD Controls

**English** | [Русский](README.ru.md)

Material quick controls for Caelestia, packaged as a **bar widget with a
popout** (no core patches required):

- volume slider and output-device picker (native Material menu);
- microphone level and input picker (native Material menu);
- brightness slider, light/dark theme switch and night mode;
- tooltips, animated icon swaps, palette colours from the launcher scheme;
- 52 UI languages selected from the system locale.

![Controls](docs/screenshots/en/output-menu.png)

## Install

1. Install the plugin from the store (or copy the folder to
   `~/.config/caelestia/plugins/caelestia-osd-controls/`).
2. Open **Nexus → Taskbar → Toggle & rearrange**, find **OSD Controls** and
   enable it in the right zone.
3. Click the tune icon to open the popout.

No shell restart is required. The plugin is self-contained.

## Optional: OSD integration

The same components can also live in the right-hand OSD. That requires the
small core hooks documented in [docs/core-hooks.md](docs/core-hooks.md), which
the store does not install. They are optional and not needed for the bar
widget.

## Localization

All user-visible strings live in [`i18n.js`](i18n.js). Language selection:
`LC_ALL` → `LC_MESSAGES` → `LANG` → `Qt.locale()`, regional variants first
(`pt_BR`, `zh_CN`, `zh_TW`), two-letter fallback, English fallback. Every key
exists in all 52 languages.

## Screenshots

| Output | Output menu |
| --- | --- |
| ![Output](docs/screenshots/en/output.png) | ![Output menu](docs/screenshots/en/output-menu.png) |

| Microphone menu | Brightness |
| --- | --- |
| ![Microphone menu](docs/screenshots/en/mic-menu.png) | ![Brightness](docs/screenshots/en/brightness.png) |

## Requirements

Caelestia 2.8.0+, PipeWire audio, Brightness service, Night Color
(`HyprSunset`).

## License

MIT. See [LICENSE](LICENSE).
