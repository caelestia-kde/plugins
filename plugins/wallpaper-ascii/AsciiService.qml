import QtQuick
import QtCore
import "."

// Reads the plugin's settings and measures the font. Nothing here runs per
// frame: the art is drawn entirely by the widget's shaders.
Item {
    id: root

    Settings {
        id: cfg

        category: "Plugin_wallpaper-ascii"
    }

    function intSetting(key: string, fallback: int, minimum: int, maximum: int): int {
        const number = Number(cfg.value(key, fallback));
        if (!isFinite(number))
            return fallback;
        return Math.max(minimum, Math.min(maximum, Math.round(number)));
    }

    function boolSetting(key: string, fallback: bool): bool {
        return String(cfg.value(key, fallback)) !== "false";
    }

    function mirrorSettings(): void {
        AsciiStore.columns = root.intSetting("columns", 200, 40, 1000);
        AsciiStore.fontFamily = String(cfg.value("font_family", ""));
        let ramp = String(cfg.value("ramp", "@%#*+=-:. "));
        ramp = ramp.replace(/[\r\n\t]/g, "");
        if (ramp.length < 2)
            ramp = "@%#*+=-:. ";
        AsciiStore.ramp = ramp;
        AsciiStore.invertRamp = root.boolSetting("invert_ramp", false);
        AsciiStore.hideWallpaper = root.boolSetting("hide_wallpaper", false);
        const mode = String(cfg.value("color_mode", "Original"));
        AsciiStore.colorMode = ["Original", "Mono", "1-bit"].includes(mode) ? mode : "Original";
        AsciiStore.monoColor = String(cfg.value("mono_color", ""));
        AsciiStore.threshold = root.intSetting("threshold", 50, 0, 100);
    }

    // Two rows of twenty characters at pixelSize 100. Font metrics scale
    // linearly, so these two numbers describe the cell at any size.
    Text {
        id: probe

        visible: false
        font.family: AsciiStore.fontFamily !== "" ? AsciiStore.fontFamily : "monospace"
        font.pixelSize: 100
        text: "00000000000000000000\n00000000000000000000"
        wrapMode: Text.NoWrap

        onImplicitWidthChanged: root.measure()
        onImplicitHeightChanged: root.measure()
    }

    function measure(): void {
        if (probe.implicitWidth <= 0 || probe.implicitHeight <= 0)
            return;
        AsciiStore.cellWidthFactor = probe.implicitWidth / 2000;
        AsciiStore.cellAspect = probe.implicitHeight * 10 / probe.implicitWidth;
    }

    Component.onCompleted: {
        root.mirrorSettings();
        root.measure();
    }
}
