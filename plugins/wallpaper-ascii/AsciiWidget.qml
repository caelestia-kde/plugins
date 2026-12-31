pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Window
import Caelestia.Config
import qs.services
import "."

// Desktop background widget: redraws the shell's wallpaper as monospace
// characters, entirely on the GPU. It sits above the wallpaper layer and below
// the desktop icons.
//
//   wallpaper layer -> texture, 4x4 texels per cell
//                   -> cells.frag: one averaged pixel per cell
//                   -> ascii.frag: cell colour + glyph atlas -> screen
//
// The wallpaper layer is what the shell already draws, when it does, so
// nothing is decoded twice. Otherwise see OwnWallpaper.qml. No JavaScript runs
// per frame.
Item {
    id: root

    // Context the shell injects when it loads the widget (see Background.qml).
    property var screen
    property var background

    // ---- Geometry ----------------------------------------------------------

    readonly property int cols: Math.max(8, Math.min(1000, AsciiStore.columns))
    readonly property real cellW: root.width / root.cols
    readonly property real cellH: root.cellW * AsciiStore.cellAspect
    readonly property int rows: root.cellH > 0 ? Math.max(1, Math.floor(root.height / root.cellH)) : 1
    readonly property size grid: Qt.size(root.cols, root.rows)

    readonly property var chars: Array.from(AsciiStore.ramp.length >= 2 ? AsciiStore.ramp : "@%#*+=-:. ")

    // ---- Colours -----------------------------------------------------------

    readonly property bool hasMonoColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(AsciiStore.monoColor)
    readonly property color monoColor: root.hasMonoColor ? AsciiStore.monoColor : Colours.palette.m3onSurface

    // ---- The wallpaper -----------------------------------------------------

    // The shell's wallpaper layer: the sibling of our Loader that holds the
    // wallpaper. The shell offers plugins no handle to it, so look for it.
    property Item wallpaperLayer: null

    function findWallpaperLayer(): Item {
        const host = root.parent?.parent ?? null;
        if (host === null)
            return null;
        for (const layer of host.children) {
            for (const child of layer.children) {
                // Wallpaper.qml is the only item with a desktopRect.
                if (child.item && child.item.desktopRect !== undefined)
                    return layer;
            }
        }
        return null;
    }

    // With skwd (the default once it is installed) or Plasma as the wallpaper
    // engine, the shell draws no wallpaper and we load our own copy.
    readonly property bool useOwnCopy: !Config.background.wallpaperEnabled

    readonly property string wallpaperPath: {
        if (Config.background.perScreenWallpapers && root.screen) {
            const own = Wallpapers.screenPaths?.[root.screen.name] ?? "";
            if (own !== "")
                return own;
        }
        return Wallpapers.actualCurrent || "";
    }

    OwnWallpaper {
        id: ownWallpaper

        anchors.fill: parent
        path: root.useOwnCopy ? root.wallpaperPath : ""
        fillMode: Config.background.wallpaperFillMode
    }

    readonly property Item textureSource: root.useOwnCopy ? ownWallpaper : root.wallpaperLayer

    // Loaded asynchronously by the shell, so keep looking until it is there -
    // and keep looking after that: if the shell ever rebuilds the background
    // window, a stale layer pointer would freeze the art on an old picture.
    // A failed look keeps whatever we already have, so a momentary miss
    // cannot hide working art.
    Timer {
        interval: 500
        repeat: true
        triggeredOnStart: true
        running: !root.useOwnCopy
        onTriggered: {
            const found = root.findWallpaperLayer();
            if (found !== null && found !== root.wallpaperLayer)
                root.wallpaperLayer = found;
        }
    }

    readonly property bool previewing: Wallpapers.previewing
    readonly property bool editingIcons: ContextMenuStore.editMode
    readonly property bool shown: (root.useOwnCopy ? ownWallpaper.ready : root.wallpaperLayer !== null) && root.width > 0 && root.height > 0 && !root.previewing && !root.editingIcons

    // ---- Pipeline ----------------------------------------------------------

    // Only re-renders when the wallpaper layer changes: once for a still
    // picture, once per video frame for a video.
    ShaderEffectSource {
        id: wallpaperTexture

        visible: false
        // Our own copy stays attached even while the art is off, or it would
        // show up on the desktop.
        sourceItem: root.shown || root.useOwnCopy ? root.textureSource : null
        sourceRect: Qt.rect(0, 0, root.cols * root.cellW, root.rows * root.cellH)
        textureSize: Qt.size(root.cols * 4, root.rows * 4)
        // With the shell's own layer, keep it drawing behind the widget so
        // the wallpaper shows through the gaps between glyphs. Our own copy
        // must stay hidden, or it would appear on the desktop next to the art.
        hideSource: root.useOwnCopy
    }

    ShaderEffect {
        id: averager

        width: root.cols
        height: root.rows
        blending: false

        property var source: wallpaperTexture
        property size grid: root.grid

        fragmentShader: Qt.resolvedUrl("shaders/cells.frag.qsb")
    }

    ShaderEffectSource {
        id: cellTexture

        visible: false
        sourceItem: averager
        textureSize: root.grid
        hideSource: true
        smooth: false
    }

    // The ramp, one character per cell, drawn once. Glyphs are laid out large
    // and scaled down so fractional cell sizes stay exact.
    Item {
        id: atlasItem

        width: root.chars.length * root.cellW
        height: root.cellH

        Repeater {
            model: root.chars

            Item {
                id: slot

                required property string modelData
                required property int index

                x: slot.index * root.cellW
                width: root.cellW
                height: root.cellH
                clip: true

                Text {
                    text: slot.modelData
                    textFormat: Text.PlainText
                    color: "white"
                    font.family: AsciiStore.fontFamily !== "" ? AsciiStore.fontFamily : "monospace"
                    font.pixelSize: 64
                    transformOrigin: Item.TopLeft
                    scale: AsciiStore.cellWidthFactor > 0 ? root.cellW / (64 * AsciiStore.cellWidthFactor) : 1
                }
            }
        }
    }

    ShaderEffectSource {
        id: atlasTexture

        visible: false
        sourceItem: atlasItem
        // One texel per physical screen pixel.
        textureSize: Qt.size(Math.ceil(atlasItem.width * Screen.devicePixelRatio), Math.ceil(atlasItem.height * Screen.devicePixelRatio))
        hideSource: true
    }

    ShaderEffect {
        anchors.fill: parent
        visible: root.shown

        property var cells: cellTexture
        property var atlas: atlasTexture
        property size itemSize: Qt.size(width, height)
        property size cellSize: Qt.size(root.cellW, root.cellH)
        property size grid: root.grid
        property real glyphCount: root.chars.length
        property real colorMode: AsciiStore.colorMode === "Mono" ? 1 : AsciiStore.colorMode === "1-bit" ? 2 : 0
        property real invertRamp: AsciiStore.invertRamp ? 1 : 0
        property real cut: AsciiStore.threshold / 100
        property color monoColor: root.monoColor

        fragmentShader: Qt.resolvedUrl("shaders/ascii.frag.qsb")
    }

    // Say why nothing shows instead of leaving the desktop looking untouched.
    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 48
        visible: !root.shown && !root.previewing && !root.editingIcons && noteDelay.expired
        text: ownWallpaper.failed ? qsTr("Wallpaper ASCII cannot open this wallpaper.") : qsTr("Wallpaper ASCII is waiting for the wallpaper.")
        color: Colours.palette.m3onSurfaceVariant
        font.pixelSize: 13
        opacity: 0.85
    }

    Timer {
        id: noteDelay

        property bool expired: false

        interval: 5000
        running: true
        onTriggered: expired = true
    }
}
