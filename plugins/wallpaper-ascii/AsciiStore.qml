pragma Singleton

import QtQuick

// Settings shared between the plugin's service, which reads them, and the
// desktop widget, which renders with them. The two are separate component
// trees, so everything they exchange lives here.
//
// This file is declared in qmldir, so it must not import qs.* (a qmldir module
// compiles in a strict context where those do not resolve).
QtObject {
    // ---- Settings mirror, written by AsciiService on every plugin load ----

    property int columns: 200
    property string fontFamily: ""
    property string ramp: "@%#*+=-:. "
    property bool invertRamp: false
    // Hide the wallpaper behind the glyphs: dark gaps between the characters
    // instead of the wallpaper showing through them.
    property bool hideWallpaper: false
    // "Original" tints each character, "Mono" paints the ramp with one colour,
    // "1-bit" keeps two characters and a brightness cut.
    property string colorMode: "Original"
    property string monoColor: ""
    property int threshold: 50

    // ---- Font metrics, measured by AsciiService ----
    // Character width per font pixelSize unit, and line height per character
    // width. The fallbacks match a typical monospace font.
    property real cellWidthFactor: 0.6
    property real cellAspect: 2.0
}
