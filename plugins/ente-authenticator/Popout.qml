pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Layouts
import QtCore
import Quickshell
import Quickshell.Io
import Caelestia
import Caelestia.Config
import qs.components
import qs.components.controls
import qs.services
import "Model.js" as Model
import "."

Item {
    id: root

    Settings {
        id: cfg
        category: "Plugin_ente-authenticator"
        property string sortMode: "recent"
        property bool closeOnCopy: true
        property bool toastOnCopy: true
        property int clipboardClearSec: 20
        property string cliPath: "ente"
        property string accountName: ""
        property string pinsJson: "{}"
        property string usedJson: "{}"
    }

    readonly property string sortMode: ["recent", "alpha", "vault"].indexOf(String(cfg.sortMode)) >= 0 ? String(cfg.sortMode) : "recent"
    readonly property bool closeOnCopy: cfg.closeOnCopy
    readonly property bool toastOnCopy: cfg.toastOnCopy
    readonly property int clipboardClearSec: {
        var n = parseInt(String(cfg.clipboardClearSec), 10);
        return (isFinite(n) && n >= 0) ? Math.min(n, 600) : 20;
    }
    readonly property string cliPath: String(cfg.cliPath || "")
    readonly property string accountName: String(cfg.accountName || "")

    readonly property bool opened: visible && EnteBridge.popoutShown
    property string searchText: ""
    property int selectedIndex: 0
    property string copiedKey: ""
    property real nowSec: Date.now() / 1000

    property var pins: ({})
    property var used: ({})
    property var _copyRequests: ({})

    property string syncMessage: ""
    property bool syncMessageError: false

    property bool diagnosticsOpen: false
    property var diagResult: null
    property bool diagRunning: false
    property bool diagTimedOut: false
    property string diagOut: ""
    property string diagCopyPending: ""
    property bool diagCopyTimedOut: false
    property bool diagCopyBusy: false
    property string diagCopyStatus: ""

    function close(): void { EnteBridge.close(); }

    Component.onCompleted: loadPrefs()
    Component.onDestruction: {
        svc.cancel();
        cancelDiagnostics();
        syncMessageTimer.stop();
    }

    Connections {
        target: EnteBridge
        function onRefreshRequested() { if (root.opened && !root.diagnosticsOpen) svc.refresh(); }
        function onCopyResult(id, ok, reason, label, toast) { root._onCopyResult(id, ok); }
    }

    Connections {
        target: svc
        function onSyncFinished(ok, code) {
            if (ok) {
                root.nowSec = Date.now() / 1000;
                root.syncMessage = qsTr("Synced. Accounts are up to date.");
                root.syncMessageError = false;
                syncMessageTimer.restart();
            } else {
                root.syncMessage = Model.syncErrorHint(code);
                root.syncMessageError = true;
                syncMessageTimer.stop();
            }
        }
    }

    // Pins and recents hold account ids and timestamps only, never codes. They
    // live in the shell's settings store, so no extra helper or state file is needed.
    function loadPrefs(): void {
        pins = Model.cleanPins(Model.parseMap(cfg.pinsJson));
        used = Model.cleanUsed(Model.parseMap(cfg.usedJson));
    }

    function _syncSettings(): void {
        if (cfg && typeof cfg.sync === "function") cfg.sync();
    }

    function togglePin(entry): void {
        var key = Model.entryKey(entry);
        if (!key) return;
        var next = Object.assign({}, pins);
        if (next[key]) delete next[key]; else next[key] = true;
        pins = Model.limitPins(next, 400);
        cfg.pinsJson = JSON.stringify(pins);
        _syncSettings();
    }

    function markUsed(entry): void {
        var key = Model.entryKey(entry);
        if (!key) return;
        var next = Object.assign({}, used);
        next[key] = Math.floor(Date.now() / 1000);
        used = Model.limitUsed(next, 400);
        cfg.usedJson = JSON.stringify(used);
        _syncSettings();
    }

    readonly property var rows: Model.rankEntries(svc.result.entries, searchText, pins, used, sortMode)
    readonly property var selectedRow: rows.length ? rows[Math.min(selectedIndex, rows.length - 1)] : null
    readonly property int hotpCount: Model.countHotp(svc.result.entries)

    readonly property string statusLine: {
        if (svc.refreshing && svc.result.entries.length === 0) return qsTr("Loading…");
        if (!svc.result.ok && svc.result.error) return Model.errorHint(svc.result.error);
        if (rows.length === 0) {
            if (searchText.length) return qsTr("No matches");
            if (svc.refreshing) return qsTr("Loading…");
            return qsTr("No accounts. Add codes in Ente Auth, then sync the Ente CLI once.");
        }
        if (svc.result.skipped.length > 0)
            return qsTr("%n account(s) could not be read: %1", "", svc.result.skipped.length).arg(svc.result.skipped.slice(0, 3).join(", "));
        if (hotpCount > 0)
            return qsTr("HOTP accounts are listed, but the Ente CLI cannot show their codes.");
        return "";
    }

    onSearchTextChanged: selectedIndex = 0

    function moveCursor(dy: int): void {
        if (rows.length === 0) return;
        selectedIndex = Math.max(0, Math.min(rows.length - 1, selectedIndex + dy));
    }

    function copySelected(): void {
        var row = selectedRow;
        if (!row) return;
        var st = Model.codeState(row.entry, nowSec);
        copyCode(row.entry, st.code);
    }

    function copyCode(entry, code): void {
        var st = Model.codeState(entry, nowSec);
        if (st.stale || st.hotp) return;
        code = String(code || "").replace(/\s+/g, "");
        if (!Model.isCode(code)) return;
        var id = EnteBridge.copy(code, clipboardClearSec, Model.entryTitle(entry), toastOnCopy);
        if (id > 0) _copyRequests[id] = { key: Model.entryKey(entry), entry: entry };
    }

    function _onCopyResult(id: int, ok: bool): void {
        var request = _copyRequests[id];
        if (request) delete _copyRequests[id];
        if (!ok || !request) return;
        copiedKey = request.key;
        markUsed(request.entry);
        if (closeOnCopy) closeAfterCopy.restart(); else copiedTimer.restart();
    }

    function startSync(): void {
        if (svc.syncing) return;
        syncMessage = "";
        syncMessageError = false;
        syncMessageTimer.stop();
        svc.sync();
    }

    // Setup Diagnostics ------------------------------------------------------

    function diagSettings(): var {
        return {
            cliPath: String(cfg.cliPath === undefined ? "" : cfg.cliPath),
            accountName: String(cfg.accountName === undefined ? "" : cfg.accountName),
            sortMode: String(cfg.sortMode === undefined ? "recent" : cfg.sortMode),
            clipboardClearSec: cfg.clipboardClearSec
        };
    }

    function runDiagnostics(): void {
        diagCopyStatus = "";
        diagCopyWatchdog.stop();
        diagCopyBusy = false;
        diagCopyPending = "";
        if (diagCopyProc.running) diagCopyProc.running = false;
        diagResult = null;
        diagTimedOut = false;
        diagOut = "";
        diagWatchdog.stop();
        if (diagProc.running) diagProc.running = false;
        if (!EntePaths.ready) {
            diagRunning = false;
            diagResult = Model.buildDiagnostics({ ok: false, error: "DIAG_MISSING" }, diagSettings(), { loaded: EnteBridge.pluginReady, registered: EnteBridge.pluginReady });
            return;
        }
        diagRunning = true;
        var cli = String(cfg.cliPath || "").trim() || "ente";
        diagProc.command = [EntePaths.diag, cli];
        diagProc.running = true;
        diagWatchdog.restart();
    }

    function _finishDiagnostics(exitCode: int, normal: bool): void {
        diagWatchdog.stop();
        if (!diagRunning) return;
        diagRunning = false;
        var facts = Model.parseDiag(diagOut, diagTimedOut ? -1 : exitCode, !normal && !diagTimedOut, diagTimedOut);
        diagOut = "";
        diagResult = Model.buildDiagnostics(facts, diagSettings(), { loaded: EnteBridge.pluginReady, registered: EnteBridge.pluginReady });
    }

    function cancelDiagnostics(): void {
        diagWatchdog.stop();
        diagRunning = false;
        diagTimedOut = false;
        diagOut = "";
        if (diagProc.running) diagProc.running = false;
        diagCopyWatchdog.stop();
        diagCopyTimedOut = false;
        diagCopyBusy = false;
        diagCopyPending = "";
        if (diagCopyProc.running) diagCopyProc.running = false;
    }

    function openDiagnostics(): void {
        if (diagnosticsOpen) return;
        closeAfterCopy.stop();
        copiedKey = "";
        _copyRequests = ({});
        diagnosticsOpen = true;
        searchText = "";
        syncMessage = "";
        syncMessageError = false;
        syncMessageTimer.stop();
        svc.forget();
        runDiagnostics();
    }

    function closeDiagnostics(): void {
        if (!diagnosticsOpen) return;
        cancelDiagnostics();
        diagResult = null;
        diagCopyStatus = "";
        diagnosticsOpen = false;
        if (opened) svc.refresh();
    }

    function copyDiagnosticsReport(): void {
        if (diagRunning || !diagResult || !diagResult.report) return;
        diagCopyStatus = "";
        if (diagCopyBusy || diagCopyProc.running) return;
        diagCopyBusy = true;
        diagCopyPending = String(diagResult.report);
        diagCopyTimedOut = false;
        diagCopyProc.command = ["wl-copy"];
        diagCopyProc.stdinEnabled = true;
        diagCopyProc.running = true;
        diagCopyWatchdog.restart();
    }

    function _finishDiagCopy(ok: bool): void {
        if (!diagCopyBusy) return;
        diagCopyBusy = false;
        diagCopyWatchdog.stop();
        diagCopyPending = "";
        diagCopyStatus = ok ? qsTr("Report copied to clipboard.") : qsTr("Copy failed. Check that wl-clipboard is installed.");
    }

    onOpenedChanged: {
        if (opened) {
            forgetTimer.stop();
            diagnosticsOpen = false;
            diagResult = null;
            diagCopyStatus = "";
            syncMessage = "";
            syncMessageError = false;
            syncMessageTimer.stop();
            selectedIndex = 0;
            nowSec = Date.now() / 1000;
            svc.refresh();
        } else {
            cancelDiagnostics();
            diagnosticsOpen = false;
            diagResult = null;
            diagCopyStatus = "";
            syncMessage = "";
            syncMessageError = false;
            syncMessageTimer.stop();
            svc.cancel();
            closeAfterCopy.stop();
            copiedKey = "";
            _copyRequests = ({});
            forgetTimer.restart();
        }
    }

    Service {
        id: svc
        cliPath: root.cliPath
        accountName: root.accountName
    }

    Timer {
        interval: 1000
        repeat: true
        running: root.opened && !root.diagnosticsOpen
        onTriggered: {
            root.nowSec = Date.now() / 1000;
            svc.tick(root.nowSec);
        }
    }

    Timer { id: copiedTimer; interval: 1200; onTriggered: root.copiedKey = "" }
    Timer { id: closeAfterCopy; interval: 180; onTriggered: root.close() }
    Timer { id: forgetTimer; interval: 260; onTriggered: svc.forget() }
    Timer { id: syncMessageTimer; interval: 4000; onTriggered: if (!root.syncMessageError) root.syncMessage = "" }

    Process {
        id: diagProc
        stdinEnabled: false
        stdout: StdioCollector {
            waitForEnd: true
            onStreamFinished: root.diagOut = text
        }
        onExited: (exitCode, exitStatus) => root._finishDiagnostics(exitCode, exitStatus === 0)
    }

    Timer {
        id: diagWatchdog
        interval: 12000
        onTriggered: {
            if (!root.diagRunning) return;
            root.diagTimedOut = true;
            if (diagProc.running) diagProc.running = false;
            root._finishDiagnostics(-1, 1);
        }
    }

    Process {
        id: diagCopyProc
        stdinEnabled: false
        onStarted: {
            write(root.diagCopyPending);
            root.diagCopyPending = "";
            stdinEnabled = false;
        }
        onExited: (exitCode, exitStatus) => root._finishDiagCopy(exitCode === 0 && exitStatus === 0 && !root.diagCopyTimedOut)
    }

    Timer {
        id: diagCopyWatchdog
        interval: 5000
        onTriggered: {
            if (!root.diagCopyBusy) return;
            root.diagCopyTimedOut = true;
            if (diagCopyProc.running) diagCopyProc.running = false;
            root._finishDiagCopy(false);
        }
    }

    implicitWidth: 380
    implicitHeight: (root.diagnosticsOpen ? diagnostics.implicitHeight : content.implicitHeight) + Tokens.padding.extraLarge * 2

    MouseArea { anchors.fill: parent }

    ColumnLayout {
        id: content
        anchors.fill: parent
        anchors.margins: Tokens.padding.extraLarge
        spacing: Tokens.spacing.large
        visible: !root.diagnosticsOpen

        StyledTextField {
            id: searchField
            Layout.fillWidth: true
            placeholderText: qsTr("Search accounts")
            leadingIcon: "search"
            focus: root.opened && !root.diagnosticsOpen
            onTextChanged: root.searchText = text

            Connections {
                target: root
                function onOpenedChanged() {
                    if (root.opened) {
                        searchField.text = "";
                        searchField.forceActiveFocus();
                    }
                }
            }

            Keys.onPressed: event => {
                const ctrl = event.modifiers & Qt.ControlModifier;
                if (event.key === Qt.Key_Escape) root.close();
                else if (event.key === Qt.Key_Down || (ctrl && event.key === Qt.Key_J)) root.moveCursor(1);
                else if (event.key === Qt.Key_Up || (ctrl && event.key === Qt.Key_K)) root.moveCursor(-1);
                else if (event.key === Qt.Key_PageDown) root.moveCursor(5);
                else if (event.key === Qt.Key_PageUp) root.moveCursor(-5);
                else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) root.copySelected();
                else if (ctrl && event.key === Qt.Key_P) { if (root.selectedRow) root.togglePin(root.selectedRow.entry); }
                else return;
                event.accepted = true;
            }
        }

        RowLayout {
            Layout.fillWidth: true
            StyledText {
                Layout.fillWidth: true
                text: root.searchText.length ? qsTr("Results") : qsTr("Accounts")
                color: Colours.palette.m3primary
                font: Tokens.font.label.small
            }
            StyledText {
                visible: root.rows.length > 0
                text: String(root.rows.length)
                color: Colours.palette.m3onSurfaceVariant
                font: Tokens.font.label.small
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: text.length > 0
            text: root.statusLine
            color: (!svc.result.ok && svc.result.error) ? Colours.palette.m3error : Colours.palette.m3onSurfaceVariant
            wrapMode: Text.WordWrap
        }

        Flickable {
            id: listFlick
            Layout.fillWidth: true
            Layout.fillHeight: true
            Layout.preferredHeight: Math.min(listColumn.implicitHeight, 420)
            visible: root.rows.length > 0
            contentWidth: width
            contentHeight: listColumn.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            Connections {
                target: root
                function onSelectedIndexChanged() {
                    const item = rep.itemAt(root.selectedIndex);
                    if (!item) return;
                    if (item.y < listFlick.contentY) listFlick.contentY = item.y;
                    else if (item.y + item.height > listFlick.contentY + listFlick.height)
                        listFlick.contentY = item.y + item.height - listFlick.height;
                }
            }

            ColumnLayout {
                id: listColumn
                width: listFlick.width
                spacing: Tokens.spacing.extraSmall

                Repeater {
                    id: rep
                    model: root.rows
                    delegate: AccountRow {
                        Layout.fillWidth: true
                        nowSec: root.nowSec
                        masked: false
                        selected: index === root.selectedIndex
                        copied: root.copiedKey === Model.entryKey(entry)
                        onHovered: root.selectedIndex = index
                        onCopyRequested: root.copyCode(entry, st.code)
                        onPinToggled: root.togglePin(entry)
                    }
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            horizontalAlignment: Text.AlignHCenter
            elide: Text.ElideRight
            text: qsTr("↵ copy  ·  ^P pin  ·  esc close")
            color: Colours.palette.m3onSurfaceVariant
            font: Tokens.font.label.small
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: Tokens.spacing.small
            visible: svc.syncing || root.syncMessage.length > 0

            Row {
                visible: svc.syncing
                spacing: 3

                Repeater {
                    model: 3

                    Rectangle {
                        required property int index
                        width: 4
                        height: 4
                        radius: 2
                        color: Colours.palette.m3primary

                        SequentialAnimation on opacity {
                            running: svc.syncing
                            loops: Animation.Infinite
                            NumberAnimation { from: 0.25; to: 1; duration: 500 + index * 150 }
                            NumberAnimation { from: 1; to: 0.25; duration: 500 + index * 150 }
                        }
                    }
                }
            }

            StyledText {
                Layout.fillWidth: true
                text: svc.syncing ? qsTr("Syncing accounts…") : root.syncMessage
                color: svc.syncing ? Colours.palette.m3onSurfaceVariant
                    : (root.syncMessageError ? Colours.palette.m3error : Colours.palette.m3primary)
                font: Tokens.font.label.small
                wrapMode: Text.WordWrap
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: Tokens.spacing.small

            TextButton {
                Layout.fillWidth: true
                text: qsTr("Run Diagnostics")
                onClicked: root.openDiagnostics()
            }

            StyledRect {
                id: syncButton
                Layout.preferredWidth: 42
                Layout.preferredHeight: 42
                radius: 21
                enabled: !svc.syncing
                opacity: svc.syncing ? 0.85 : 1
                color: syncMouse.containsMouse && !svc.syncing
                    ? Colours.layer(Colours.palette.m3surfaceContainerHigh, 2)
                    : "transparent"

                MaterialIcon {
                    id: syncIcon
                    anchors.centerIn: parent
                    text: "sync"
                    color: svc.syncing ? Colours.palette.m3primary : Colours.palette.m3onSurface
                }

                RotationAnimator {
                    target: syncIcon
                    from: 0
                    to: 360
                    duration: 900
                    loops: Animation.Infinite
                    running: svc.syncing
                    onRunningChanged: if (!running) syncIcon.rotation = 0
                }

                MouseArea {
                    id: syncMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.startSync()
                }
            }
        }
    }

    Diagnostics {
        id: diagnostics
        anchors.fill: parent
        anchors.margins: Tokens.padding.extraLarge
        visible: root.diagnosticsOpen
        result: root.diagResult
        running: root.diagRunning
        copyStatus: root.diagCopyStatus
        onRunAgain: root.runDiagnostics()
        onCopyReport: root.copyDiagnosticsReport()
        onBackRequested: root.closeDiagnostics()
    }
}
