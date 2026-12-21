# HONOR OSD

An on-screen display for HONOR MagicBook laptops, rendered by Caelestia's own
bar popout container (the same plate and animation as the taskbar popouts).

![Performance mode](screenshots/profile.png)

## What it shows

- **Performance mode** (Fn+P): Smart, Performance or Hunter, polled from the
  firmware through the patched `huawei-wmi` driver (`perf_mode` attribute or
  `platform_profile`, whichever the installed driver provides).
- **Keyboard backlight** (Fn+Space): off, low, high or auto.
- **Camera** key: on or off.
- **Touchpad** toggle: on or off.
- **Refresh rate** (Fn+R): the new rate in Hz.

Camera, touchpad and refresh-rate events are pushed in by the
`honor-hotkeysd` helper over IPC.

## Screenshots

| Power modes | |
|---|---|
| ![Smart](screenshots/profile-smart.png) | ![Performance](screenshots/profile.png) |
| ![Hunter](screenshots/profile-hunter.png) | ![Keyboard backlight](screenshots/kbd.png) |
| ![Camera](screenshots/camera.png) | ![Touchpad](screenshots/touchpad.png) |
| ![Refresh rate](screenshots/refresh.png) | |

## Requirements

1. A HONOR MagicBook laptop with a patched `huawei-wmi` driver exposing the
   extra keys and firmware modes (see the `honor-hotkeys` project; an upstream
   series for platform-driver-x86 is in progress).
2. For the camera, touchpad, refresh-rate and keyboard-backlight events: the
   `honor-hotkeysd` user service, which reads `/dev/input/eventN` and calls
   `caelestia shell honorOsd osd <kind> <value>`.
3. Caelestia 2.8 or newer.

The performance-mode OSD works on its own; the rest is driven by the helper.

## Enabling

Copy the folder to `~/.config/caelestia/plugins/honor-osd` and restart the
shell:

```sh
systemctl --user restart caelestia-shell
```

The plugin is enabled by default; it registers a hidden bar widget whose only
purpose is to give the shell a native popout to render.

## Core hook

Caelestia treats every open popout as a keyboard owner unless it is listed in
`isDockPopout`. Without the hook the OSD takes the keyboard for its two
seconds, the `caelestia-opacity` KWin rule dims the previously focused window,
and the popout is closed while a fullscreen window is active.

A ready patch for Caelestia 2.8.0 is in [`docs/core-hook.patch`](docs/core-hook.patch).
It adds one name to that list in `shell/modules/bar/popouts/Wrapper.qml`; it is
the only core change the plugin needs.

From a `caelestia-kde/caelestia` checkout:

```sh
git apply docs/core-hook.patch
```

For a shell already installed into the configuration directory (the patch
paths have an extra `shell/` prefix there):

```sh
patch -p2 -d ~/.config/quickshell/caelestia < docs/core-hook.patch
```

Then restart the shell:

```sh
systemctl --user restart caelestia-shell
```

Re-apply after a shell update if it is overwritten. More context is in
[`docs/core-hooks.md`](docs/core-hooks.md).

## Verification

- Press Fn+P: the popout shows the new mode and `powerprofilesctl` follows.
- Press Fn+Space: the backlight cycles and the popout shows the level.
- `caelestia shell honorOsd osd camera off` shows the camera plate manually.

## Known limitations

- Hunter is reported as Performance when the driver only exposes
  `platform_profile` (power-profiles-daemon has no separate Hunter profile).
- The camera state is derived from the key press, not read back from the EC.
- The refresh-rate toggle switches between the lowest and the highest rate of
  the current resolution.

## License

MIT
