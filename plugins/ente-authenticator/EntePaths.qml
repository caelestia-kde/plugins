pragma Singleton

import QtQuick
import Quickshell

Singleton {
    readonly property string dir: {
        var s = String(Qt.resolvedUrl("."));
        if (s.indexOf("file://") === 0) s = s.substring(7);
        if (s.length && s.charAt(s.length - 1) !== "/") s += "/";
        return s;
    }

    readonly property bool ready: dir.charAt(0) === "/"

    readonly property string run: dir + "bin/ente-run"
    readonly property string clipcheck: dir + "bin/ente-clipcheck"
    readonly property string diag: dir + "bin/ente-diag"
    readonly property string metadata: dir + "metadata.json"
}
