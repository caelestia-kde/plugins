pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.services

// HONOR DRB-P hotkey OSD.
//
// The visible part is OsdPopout.qml, rendered by Caelestia's own bar popout
// container (metadata barWidgets). This root only receives events: the patched
// huawei-wmi driver exposes the EC performance mode in perf_mode, and the
// honor-hotkeysd helper pushes camera/touchpad/refresh-rate events over IPC.
Scope {
    id: root

    // Distance the plate above the bar stays open.
    readonly property int hideDelay: 2200

    property var popouts: null
    property string lastPerf: ""

    function showEvent(kind: string, value: string): void {
        HonorOsdState.setEvent(String(kind), String(value));
        openPopout();
        hideTimer.restart();
    }

    function openPopout(): void {
        const bar = Visibilities.activeBar();
        const target = bar?.popouts;
        if (!target)
            return;

        root.popouts = target;
        target.sourcePanel = "bar";
        target.currentName = "honor-osd";
        target.currentCenter = bar.isHorizontal ? bar.screen.width / 2 : bar.screen.height / 2;
        target.staysOpen = false;
        target.hasCurrent = true;
    }

    function closePopout(): void {
        const target = root.popouts;
        if (target && target.hasCurrent && target.currentName === "honor-osd")
            target.hasCurrent = false;
    }

    IpcHandler {
        target: "honorOsd"

        function osd(kind: string, value: string): void {
            root.showEvent(kind, value);
        }
    }

    Timer {
        id: hideTimer

        interval: root.hideDelay
        onTriggered: root.closePopout()
    }

    // The patched driver caches the EC mode, so this read never hits the EC.
    Process {
        id: perfWatcher

        running: true
        command: ["bash", "-c", "while :; do v=$(cat /sys/devices/platform/huawei-wmi/perf_mode 2>/dev/null) || v=$(cat /sys/firmware/acpi/platform_profile 2>/dev/null); [ -n \"$v\" ] || v=x; echo \"$v\"; sleep 0.4; done"]

        stdout: SplitParser {
            onRead: line => {
                const value = String(line).trim();
                if (!/^[0-9]+$/.test(value) && value !== "balanced" && value !== "performance")
                    return;
                if (root.lastPerf === "") {
                    root.lastPerf = value;
                    return;
                }
                if (value !== root.lastPerf) {
                    root.lastPerf = value;
                    root.showEvent("profile", value);
                }
            }
        }
    }
}
