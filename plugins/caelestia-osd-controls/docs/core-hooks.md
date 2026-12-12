# Caelestia OSD core hooks

Caelestia's plugin loader mounts `main.qml` and can register bar widgets, but
it has no API for adding controls to the OSD. These small hooks connect the
plugin components to the right-hand OSD panel.

The snippets below target Caelestia 2.8.0. Keep them in a local patch and
re-apply after shell updates; they are not shipped as replacement core files
because the surrounding code changes between releases.

## 1. `modules/osd/Content.qml`

Combine both menus into the flag used to keep the OSD open:

```qml
property bool popupOpen: (outputSelector.item ? outputSelector.item.popupOpen : false)
    || (micControls.item ? micControls.item.popupOpen : false)
```

Replace the volume loader with a vertical capsule that contains the slider and
the plugin's output button:

```qml
ColumnLayout {
    Layout.alignment: Qt.AlignHCenter
    spacing: Math.floor(Tokens.spacing.extraSmall / 2)

    StyledRect {
        id: volumeCapsule

        Layout.alignment: Qt.AlignHCenter
        implicitWidth: Tokens.sizes.osd.sliderWidth
        implicitHeight: Config.osd.enableVolume !== false ? Tokens.sizes.osd.sliderHeight : 0
        visible: Config.osd.enableVolume !== false
        color: Colours.layer(Colours.palette.m3surfaceContainer, 2)
        topLeftRadius: Tokens.rounding.full
        topRightRadius: Tokens.rounding.full
        bottomLeftRadius: Tokens.rounding.medium / 2
        bottomRightRadius: Tokens.rounding.medium / 2

        CustomMouseArea {
            anchors.fill: parent

            function onWheel(event: WheelEvent) {
                if (event.angleDelta.y > 0)
                    Audio.incrementVolume();
                else if (event.angleDelta.y < 0)
                    Audio.decrementVolume();
            }

            FilledSlider {
                anchors.fill: parent

                trackColour: "transparent"
                bottomRadius: Tokens.rounding.medium / 2
                icon: root.getVolumeIcon(value, root.muted)
                value: root.volume
                to: GlobalConfig.services.maxVolume
                animationMode: Config.osd.sliderAnimation
                onMoved: Audio.setVolume(value)
            }
        }
    }

    Loader {
        id: outputSelector

        Layout.alignment: Qt.AlignHCenter
        Layout.preferredWidth: Tokens.sizes.osd.sliderWidth
        Layout.preferredHeight: Tokens.sizes.osd.sliderWidth
        source: "file://" + Quickshell.env("HOME")
            + "/.config/caelestia/plugins/caelestia-osd-controls/OsdSelector.qml"
    }
}
```

Replace the microphone and brightness loaders:

```qml
Loader {
    id: micControls

    Layout.alignment: Qt.AlignHCenter
    Layout.preferredWidth: Tokens.sizes.osd.sliderWidth
    Layout.preferredHeight: micControls.item ? micControls.item.implicitHeight : 0
    active: Config.osd.enableMicrophone && (!Config.osd.enableBrightness || !root.visibilities.session)
    visible: active
    source: "file://" + Quickshell.env("HOME")
        + "/.config/caelestia/plugins/caelestia-osd-controls/MicControls.qml"
}

Loader {
    id: brightnessControls

    Layout.alignment: Qt.AlignHCenter
    Layout.preferredWidth: Tokens.sizes.osd.sliderWidth
    Layout.preferredHeight: brightnessControls.item ? brightnessControls.item.implicitHeight : 0
    active: Config.osd.enableBrightness
    visible: active
    source: "file://" + Quickshell.env("HOME")
        + "/.config/caelestia/plugins/caelestia-osd-controls/BrightnessControls.qml"

    onLoaded: if (item)
        item.monitor = root.monitor

    Binding {
        target: brightnessControls.item
        property: "monitor"
        value: root.monitor
        when: brightnessControls.item !== null
    }
}
```

## 2. `components/controls/FilledSlider.qml`

Allow the OSD capsule to own the background and to match the junction radius,
and animate icon swaps without animating the drag value:

```qml
property color trackColour: Colours.layer(Colours.palette.m3surfaceContainer, 2)
property real bottomRadius: Tokens.rounding.full
```

Apply both to the background and its fill:

```qml
color: root.trackColour
radius: Tokens.rounding.full
bottomLeftRadius: root.bottomRadius
bottomRightRadius: root.bottomRadius
```

In the handle icon:

```qml
animate: !moving
```

## 3. `modules/osd/Wrapper.qml`

```qml
readonly property bool contentPopupOpen: content.item ? content.item.popupOpen : false
```

Keep the OSD alive while a menu is open:

```qml
if (!root.hovered && !root.contentPopupOpen)
    root.visibilities.osd = false;
```

## 4. `modules/drawers/Interactions.qml`

Everywhere `visibilities.osd` / `hovered` is set from `showOsd`:

```qml
visibilities.osd = showOsd || panels.osd.contentPopupOpen;
root.panels.osd.hovered = showOsd || panels.osd.contentPopupOpen;
```

Also cover the fullscreen branch and `onContainsMouseChanged` /
`onLauncherChanged` with the same `contentPopupOpen` guard.

## 5. `modules/drawers/ContentWindow.qml`

The native Material menu extends beyond the right panel. Capture the full input
region while it is open so the menu receives clicks:

```qml
readonly property bool capturesOverlayInput:
    hasOpenOverlay || Visibilities.contextPopoutOpen || (panels.osd.contentPopupOpen ?? false)
```

The `mask` already upgrades to `fullRegion` when `capturesOverlayInput` is true.
