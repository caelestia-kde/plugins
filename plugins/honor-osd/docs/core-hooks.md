# Caelestia core hooks for honor-osd

The plugin is self-contained apart from one line in the shell: it declares a
hidden bar widget with a popout and opens it through
`Visibilities.activeBar().popouts`. The patch is shipped in
[`core-hook.patch`](core-hook.patch).

## Why the hook is needed

`Panels.wantsKeyboard` treats every open popout as a keyboard owner unless it
is a "dock popout" (`isDockPopout` in `modules/bar/popouts/Wrapper.qml`). When
this OSD popout takes the keyboard, three things happen:

- the previously focused window loses focus for the two seconds the OSD is up;
- Caelestia's `caelestia-opacity` KWin rule (`opacityinactive=95`) dims that
  window, the visible "active window became translucent" effect;
- the popout is closed while a fullscreen window is active, so Fn+P would show
  no OSD in a game or a fullscreen video.

Marking the OSD as transient keeps the bar window at `WlrKeyboardFocus.None`,
leaves the focused application active and opaque, and lets the plate render
through the normal popout container.

## Applying the patch

The patch is against `caelestia-kde/caelestia` 2.8.0 (file
`shell/modules/bar/popouts/Wrapper.qml`). The change is:

```diff
-    readonly property bool isDockPopout: currentName === "dockhover" || ... || currentName === "github" || currentIsContext
+    readonly property bool isDockPopout: currentName === "dockhover" || ... || currentName === "github" || currentName === "honor-osd" || currentIsContext
```

From a checkout:

```sh
git apply docs/core-hook.patch
```

In an installed configuration (`~/.config/quickshell/caelestia`, where the
`shell/` prefix is absent):

```sh
patch -p2 -d ~/.config/quickshell/caelestia < docs/core-hook.patch
```

Restart the shell afterwards. The same patch also lives in the project
repository at `patches/caelestia-core-honor-osd.patch`.

Re-apply it after a Caelestia update; package managers overwrite the file. If
the core ever gains a plugin-facing flag for transient popouts, the name can be
dropped from the list and the plugin metadata can carry the flag instead.
