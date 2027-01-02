import QtQuick
import Quickshell
import "."

// Wallpaper ASCII: draws the wallpaper as characters on the desktop.
// AsciiService reads the settings; AsciiWidget.qml - registered as a
// background widget in metadata.json - does the rendering.
Scope {
    AsciiService {}
}
