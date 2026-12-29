pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import "Model.js" as Model
import "."

// Loads the account list with one offline `ente auth code list` call, then asks
// for each TOTP/Steam code with `ente auth code view <id>`. Only two CLI
// processes run at a time, nothing runs while the popout is closed, and codes
// live in memory only. Automatic calls use --offline --no-input. The explicit
// sync() call runs the online list command once, then reloads codes offline.
Item {
    id: root

    property string cliPath: "ente"
    property string accountName: ""

    property var result: Model.normalizeList(null)
    property bool refreshing: false
    property bool syncing: false

    signal syncFinished(bool ok, string code)

    readonly property int workerCount: 2
    readonly property int listTimeoutMs: 15000
    readonly property int syncTimeoutMs: 30000
    readonly property int viewTimeoutMs: 10000

    property int _epoch: 0
    property int _runEpoch: 0
    property bool _wantRefresh: false
    property bool _listActive: false
    property bool _listTimedOut: false
    property string _listOut: ""
    property string _listErr: ""
    property bool _syncTimedOut: false
    property string _syncOut: ""
    property string _syncErr: ""
    property var _queue: []
    property var _pending: ({})
    property var _busy: ({})
    property var _fails: ({})
    property var _reasons: ({})
    property var _workerJob: ({})

    function _command(args) {
        var cli = String(cliPath || "").trim() || "ente";
        return [EntePaths.run, cli].concat(args);
    }

    function _find(id) {
        var list = (result && result.entries) || [];
        for (var i = 0; i < list.length; i++)
            if (list[i] && list[i].id === id) return list[i];
        return null;
    }

    function _dropWork() {
        _queue = [];
        _pending = {};
        _busy = {};
        _fails = {};
        _reasons = {};
        _workerJob = {};
        for (var i = 0; i < workers.count; i++) {
            var w = workers.itemAt(i);
            if (w) w.stop();
        }
    }

    function refresh() {
        if (syncing) return;
        if (!EntePaths.ready) {
            result = Model.normalizeList(Model.failure("PLUGIN_PATH", ""));
            return;
        }
        _epoch += 1;
        _dropWork();
        if (listProc.running || _listActive) {
            _wantRefresh = true;
            return;
        }
        _runEpoch = _epoch;
        _wantRefresh = false;
        _startList();
    }

    function cancel() {
        _epoch += 1;
        _wantRefresh = false;
        _listActive = false;
        _listTimedOut = false;
        refreshing = false;
        listWatchdog.stop();
        _listOut = "";
        _listErr = "";
        if (listProc.running) listProc.running = false;
        syncing = false;
        _syncTimedOut = false;
        _syncOut = "";
        _syncErr = "";
        syncWatchdog.stop();
        if (syncProc.running) syncProc.running = false;
        _dropWork();
    }

    function forget() {
        cancel();
        result = Model.normalizeList(null);
    }

    function _startList() {
        if (listProc.running || _listActive) {
            _wantRefresh = true;
            return;
        }
        _listActive = true;
        _listTimedOut = false;
        _listOut = "";
        _listErr = "";
        refreshing = true;
        listProc.command = _command(Model.cliListArgs(accountName));
        listProc.running = true;
        listWatchdog.restart();
    }

    function _finishList(exitCode, exitStatus, timedOut) {
        listWatchdog.stop();
        _listActive = false;
        var outText = _listOut;
        var errText = _listErr;
        _listOut = "";
        _listErr = "";
        if (_runEpoch !== _epoch) {
            refreshing = false;
            if (_wantRefresh) {
                _wantRefresh = false;
                _runEpoch = _epoch;
                _startList();
            }
            return;
        }
        refreshing = false;
        var res = Model.parseEnteList(outText, exitCode, exitStatus !== 0, timedOut, errText);
        _dropWork();
        if (!res.ok) {
            result = res;
            return;
        }
        result = res;
        var jobs = Model.initialJobs(res.entries);
        for (var i = 0; i < jobs.length; i++)
            _enqueue(jobs[i].id, jobs[i].reason);
        _pump();
    }

    // Explicit online sync. It runs only when the user clicks Sync. On failure
    // the existing account list and codes stay in memory.
    function sync(): bool {
        if (!Model.canStartSync(syncing, syncProc.running)) return false;
        if (!EntePaths.ready) {
            syncFinished(false, "PLUGIN_PATH");
            return false;
        }
        _epoch += 1;
        _wantRefresh = false;
        _listActive = false;
        _listTimedOut = false;
        refreshing = false;
        listWatchdog.stop();
        _listOut = "";
        _listErr = "";
        if (listProc.running) listProc.running = false;
        _dropWork();
        syncing = true;
        _syncTimedOut = false;
        _syncOut = "";
        _syncErr = "";
        syncProc.command = _command(Model.cliSyncArgs(accountName));
        syncProc.running = true;
        syncWatchdog.restart();
        return true;
    }

    function _resumeWork() {
        if (!result || !result.ok) return;
        var jobs = Model.initialJobs(result.entries);
        for (var i = 0; i < jobs.length; i++)
            _enqueue(jobs[i].id, jobs[i].reason);
        _pump();
    }

    function _finishSync(exitCode, exitStatus, timedOut) {
        if (!syncing) return;
        syncing = false;
        syncWatchdog.stop();
        var outText = _syncOut;
        var errText = _syncErr;
        _syncOut = "";
        _syncErr = "";
        _syncTimedOut = false;
        var res = Model.parseEnteList(outText, exitCode, exitStatus !== 0, timedOut, errText);
        if (!res.ok) {
            _runEpoch = _epoch;
            _resumeWork();
            syncFinished(false, (res.error && res.error.code) || "CLI_FAILED");
            return;
        }
        _epoch += 1;
        _runEpoch = _epoch;
        _dropWork();
        result = res;
        var jobs = Model.initialJobs(res.entries);
        for (var i = 0; i < jobs.length; i++)
            _enqueue(jobs[i].id, jobs[i].reason);
        _pump();
        syncFinished(true, "");
    }

    function _enqueue(id, reason) {
        id = String(id || "");
        if (!id || _pending[id]) return;
        var why = String(reason || "initial");
        _pending[id] = true;
        _reasons[id] = why;
        _queue.push({ id: id, reason: why });
    }

    function _pump() {
        if (_runEpoch !== _epoch) return;
        for (var i = 0; i < workers.count && _queue.length > 0; i++) {
            var w = workers.itemAt(i);
            if (!w || w.busy) continue;
            var job = null;
            while (_queue.length > 0) {
                var cand = _queue.shift();
                if (cand && _pending[cand.id] && !_busy[cand.id]) {
                    _busy[cand.id] = true;
                    job = cand;
                    break;
                }
            }
            if (!job) break;
            _workerJob[i] = job.id;
            w.start(_command(Model.cliViewArgs(job.id, accountName)), viewTimeoutMs);
        }
    }

    function _onViewDone(slot, exitCode, exitStatus, outText, errText, timedOut) {
        if (_workerJob[slot] === undefined) return;
        var id = String(_workerJob[slot] || "");
        delete _workerJob[slot];
        if (!id) return;
        delete _busy[id];
        delete _pending[id];
        var reason = _reasons[id] || "";
        delete _reasons[id];
        if (_runEpoch !== _epoch) {
            _pump();
            return;
        }
        var now = Date.now() / 1000;
        var entry = _find(id);
        if (!entry) {
            _pump();
            return;
        }
        var view = Model.parseEnteView(outText, exitCode, exitStatus !== 0, timedOut, errText, id, now);
        if (view.ok) {
            delete _fails[id];
            var entries = Model.applyView(result.entries, id, view, now, reason === "expiry");
            var skipped = Model.removeLabel(result.skipped, Model.entryLabel(entry));
            result = { ok: true, entries: entries, error: null, warning: "", skipped: skipped };
            _pump();
            return;
        }
        if (Model.isFatalError(view.error)) {
            _dropWork();
            refreshing = false;
            result = Model.normalizeList(Model.failure(view.error.code, view.error.message));
            return;
        }
        _fails[id] = (Number(_fails[id]) || 0) + 1;
        var errorEntries = Model.applyViewError(result.entries, id, view.error, now, _fails[id]);
        var labels = Model.addLabel(result.skipped, Model.entryLabel(entry));
        result = { ok: true, entries: errorEntries, error: null, warning: "", skipped: labels };
        _pump();
    }

    // Called by the popout's one-second timer. No CLI call happens unless a code
    // just expired or a failed account is due for a retry.
    function tick(nowSec) {
        if (_runEpoch !== _epoch) return;
        if (!result || !result.ok) return;
        var due = Model.dueJobs(result.entries, nowSec);
        if (!due) return;
        if (due.changed)
            result = { ok: true, entries: due.entries, error: null, warning: "", skipped: result.skipped || [] };
        for (var i = 0; i < due.jobs.length; i++)
            if (!_pending[due.jobs[i].id]) _enqueue(due.jobs[i].id, due.jobs[i].reason);
        _pump();
    }

    Process {
        id: listProc
        stdinEnabled: false
        stdout: StdioCollector {
            waitForEnd: true
            onStreamFinished: root._listOut = text
        }
        stderr: StdioCollector {
            waitForEnd: true
            onStreamFinished: root._listErr = text
        }
        onExited: (exitCode, exitStatus) => {
            if (root._listActive) {
                root._finishList(exitCode, exitStatus, root._listTimedOut);
                return;
            }
            if (root._wantRefresh) {
                root._wantRefresh = false;
                root._runEpoch = root._epoch;
                root._startList();
            }
        }
    }

    Timer {
        id: listWatchdog
        interval: root.listTimeoutMs
        onTriggered: {
            if (!root._listActive) return;
            root._listActive = false;
            root._listTimedOut = true;
            if (listProc.running) listProc.running = false;
            root._finishList(-1, 1, true);
        }
    }

    Process {
        id: syncProc
        stdinEnabled: false
        stdout: StdioCollector {
            waitForEnd: true
            onStreamFinished: root._syncOut = text
        }
        stderr: StdioCollector {
            waitForEnd: true
            onStreamFinished: root._syncErr = text
        }
        onExited: (exitCode, exitStatus) => root._finishSync(exitCode, exitStatus, root._syncTimedOut)
    }

    Timer {
        id: syncWatchdog
        interval: root.syncTimeoutMs
        onTriggered: {
            if (!root.syncing) return;
            root._syncTimedOut = true;
            if (syncProc.running) syncProc.running = false;
            root._finishSync(-1, 1, true);
        }
    }

    Repeater {
        id: workers
        model: root.workerCount

        ViewWorker {
            required property int index
            onFinished: (exitCode, exitStatus, outText, errText, timedOut) => root._onViewDone(index, exitCode, exitStatus, outText, errText, timedOut)
        }
    }
}
