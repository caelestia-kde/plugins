import QtQuick
import Quickshell
import Quickshell.Io

// One short-lived Ente CLI process with a watchdog. No stdin, no shell.
Item {
    id: root
    visible: false
    width: 0
    height: 0

    property bool busy: false
    property bool timedOut: false
    property string _out: ""
    property string _err: ""

    signal finished(int exitCode, int exitStatus, string stdoutText, string stderrText, bool timedOut)

    function start(command, timeoutMs) {
        if (proc.running || busy) return false;
        _out = "";
        _err = "";
        timedOut = false;
        busy = true;
        proc.command = command;
        proc.running = true;
        watchdog.interval = Math.max(1000, Number(timeoutMs) || 10000);
        watchdog.restart();
        return true;
    }

    function stop() {
        watchdog.stop();
        busy = false;
        timedOut = false;
        _out = "";
        _err = "";
        if (proc.running) proc.running = false;
    }

    function _finish(exitCode, exitStatus, wasTimeout) {
        if (!busy) return;
        busy = false;
        watchdog.stop();
        var outText = _out;
        var errText = _err;
        _out = "";
        _err = "";
        finished(exitCode, exitStatus, outText, errText, wasTimeout);
    }

    Process {
        id: proc
        stdinEnabled: false
        stdout: StdioCollector {
            waitForEnd: true
            onStreamFinished: root._out = text
        }
        stderr: StdioCollector {
            waitForEnd: true
            onStreamFinished: root._err = text
        }
        onExited: (exitCode, exitStatus) => root._finish(exitCode, exitStatus, root.timedOut)
    }

    Timer {
        id: watchdog
        interval: 10000
        onTriggered: {
            if (!root.busy) return;
            root.timedOut = true;
            if (proc.running) proc.running = false;
            root._finish(-1, 1, true);
        }
    }
}
