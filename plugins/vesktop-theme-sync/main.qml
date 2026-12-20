import QtQuick
import QtCore
import Quickshell
import Quickshell.Io
import qs.services
import "ThemeBuilder.js" as ThemeBuilder

// Headless plugin: no window, no widget. It rebuilds a Midnight-based Discord
// theme from the shell's live Material palette and writes it into the Discord
// client's themes folder, where Vesktop/Vencord reload it on change.
Item {
    id: root

    visible: false
    implicitWidth: 0
    implicitHeight: 0

    readonly property string home: Quickshell.env("HOME")
    readonly property string configHome: Quickshell.env("XDG_CONFIG_HOME") || (home + "/.config")

    Settings {
        id: cfg

        category: "Plugin_vesktop-theme-sync"

        property bool enabled: true
        property string client: "Vesktop"
        property string outputFolder: ""
        property bool keepStatusColours: true
        property string customBase: ""
    }

    function expand(path: string): string {
        return path.startsWith("~/") ? home + path.slice(1) : path;
    }

    function clientFolder(): string {
        switch (cfg.client) {
        case "Vesktop (Flatpak)":
            return home + "/.var/app/dev.vencord.Vesktop/config/vesktop/themes";
        case "Vencord":
            return configHome + "/Vencord/themes";
        case "Equibop":
            return configHome + "/equibop/themes";
        default:
            return configHome + "/vesktop/themes";
        }
    }

    readonly property string themesFolder: cfg.outputFolder !== "" ? expand(cfg.outputFolder) : clientFolder()
    readonly property string outputPath: themesFolder + "/caelestia.theme.css"
    readonly property string basePath: cfg.customBase !== "" ? expand(cfg.customBase) : decodeURIComponent(Qt.resolvedUrl("base.css").toString().replace(/^file:\/\//, ""))

    property string baseText: ""
    property string lastWritten: ""
    property string lastPath: ""

    function hex(c: color): string {
        const h = v => {
            const s = Math.round(v * 255).toString(16);
            return s.length < 2 ? "0" + s : s;
        };
        return "#" + h(c.r) + h(c.g) + h(c.b);
    }

    // Reads every palette colour in one place, so the css binding below
    // re-evaluates whenever the scheme changes.
    function snapshot(): var {
        const p = Colours.palette;
        return {
            onPrimary: hex(p.m3onPrimary),
            onSurface: hex(p.m3onSurface),
            outline: hex(p.m3outline),
            surfaceContainerHigh: hex(p.m3surfaceContainerHigh),
            surfaceContainer: hex(p.m3surfaceContainer),
            surfaceContainerLow: hex(p.m3surfaceContainerLow ?? p.m3surface),
            surfaceContainerLowest: hex(p.m3surfaceContainerLowest ?? p.m3background),
            primary: hex(p.m3primary),
            error: hex(p.m3error),
            secondary: hex(p.m3secondary),
            tertiary: hex(p.m3tertiary)
        };
    }

    readonly property string css: root.baseText === "" ? "" : ThemeBuilder.build(root.baseText, root.snapshot(), cfg.keepStatusColours)

    // The palette settles over several property changes; wait for it to stop.
    onCssChanged: debounce.restart()
    Component.onCompleted: debounce.restart()

    Timer {
        id: debounce

        interval: 300
        onTriggered: {
            if (!cfg.enabled || root.css === "")
                return;
            if (root.css === root.lastWritten && root.outputPath === root.lastPath)
                return;
            out.setText(root.css);
            root.lastWritten = root.css;
            root.lastPath = root.outputPath;
        }
    }

    FileView {
        id: base

        path: root.basePath
        preload: true
        watchChanges: true

        onLoaded: root.baseText = text()
        onFileChanged: reload()
        onLoadFailed: console.warn("vesktop-theme-sync: could not read base CSS at", root.basePath)
    }

    FileView {
        id: out

        path: root.outputPath

        // Most likely cause: the client's themes folder does not exist yet.
        // Open Vesktop > Settings > Vencord > Themes > Open Themes Folder once.
        onSaveFailed: {
            console.warn("vesktop-theme-sync: could not write", root.outputPath);
            root.lastWritten = "";
        }
    }
}
