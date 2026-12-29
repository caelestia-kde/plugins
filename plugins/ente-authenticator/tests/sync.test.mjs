import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = fileURLToPath(new URL("../", import.meta.url));
const runScript = join(pluginRoot, "bin", "ente-run");
const diagScript = join(pluginRoot, "bin", "ente-diag");
const mock = join(pluginRoot, "tests", "mock-ente");

const names = [
  "parseEnteList", "parseEnteView", "applyView", "initialJobs", "codeState",
  "cliListArgs", "cliSyncArgs", "canStartSync", "syncErrorHint", "contrastTextColor"
];
const source = readFileSync(join(pluginRoot, "Model.js"), "utf8").replace(/^\.pragma library\s*$/m, "");
const M = new Function(source + "\nreturn { " + names.join(", ") + " };")();

const IDS = {
  github1: "11111111-1111-4111-8111-111111111111",
  newSync: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
};

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function runEnte(cli, args, env = {}) {
  return spawnSync(runScript, [cli, ...args], {
    encoding: "utf8",
    timeout: 5000,
    env: { ...process.env, ...env }
  });
}

function readCalls(log) {
  return readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
}

test("explicit sync runs the online list command, automatic refresh stays offline", () => {
  const dir = tempDir("ente-sync-online-");
  const syncLog = join(dir, "sync-calls.jsonl");
  const r = runEnte(mock, M.cliSyncArgs(""), { MOCK_ENTE_MODE: "sync-updated", MOCK_ENTE_LOG: syncLog });
  assert.equal(r.status, 0);
  const parsed = M.parseEnteList(r.stdout, r.status, false, false, r.stderr);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.entries.length, 9);
  assert.equal(parsed.entries.some((e) => e.id === IDS.newSync), true);

  const calls = readCalls(syncLog);
  assert.equal(calls.length, 1);
  const args = calls[0];
  assert.deepEqual(args, ["auth", "code", "list", "--json", "--no-input", "--all"]);
  assert.equal(args.includes("--offline"), false, "explicit sync must run online");
  assert.equal(args.includes("--json"), true);
  assert.equal(args.includes("--no-input"), true);
  assert.equal(args.includes("--all"), true);
  assert.equal(args.includes("--account"), false);
  const logText = readFileSync(syncLog, "utf8");
  for (const otp of ["000123", "654321", "7K9DF", "008008", "999999", "121212"])
    assert.equal(logText.includes(otp), false, "OTP leaked into sync argv: " + otp);

  // Opening the panel and expiring a code still use the offline command.
  const listLog = join(dir, "list-calls.jsonl");
  const off = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "multiple", MOCK_ENTE_LOG: listLog });
  assert.equal(off.status, 0);
  const offParsed = M.parseEnteList(off.stdout, off.status, false, false, off.stderr);
  assert.equal(offParsed.ok, true);
  assert.equal(offParsed.entries.length, 8);
  const offArgs = readCalls(listLog)[0];
  assert.equal(offArgs.includes("--offline"), true);
  assert.equal(offArgs.includes("--json"), true);
  assert.equal(offArgs.includes("--no-input"), true);
  assert.equal(offArgs.includes("--all"), true);

  // The configured account name is passed through and sanitized, never as a flag.
  const acctRun = runEnte(mock, M.cliSyncArgs("personal"), { MOCK_ENTE_MODE: "empty" });
  assert.equal(acctRun.status, 0);
  assert.deepEqual(M.cliSyncArgs("personal"), ["auth", "code", "list", "--account", "personal", "--json", "--no-input", "--all"]);
  assert.equal(M.cliSyncArgs("--offline").includes("--account"), false);
});

test("successful sync replaces the account list and refreshes codes and countdowns", () => {
  const dir = tempDir("ente-sync-ok-");
  const envOffline = { MOCK_ENTE_MODE: "multiple" };
  const oldRun = runEnte(mock, M.cliListArgs(""), envOffline);
  const oldResult = M.parseEnteList(oldRun.stdout, oldRun.status, false, false, oldRun.stderr);
  assert.equal(oldResult.ok, true);
  assert.equal(oldResult.entries.length, 8);
  assert.equal(oldResult.entries.some((e) => e.id === IDS.newSync), false);

  // Simulate the Service sync path: online list, then offline views for new entries.
  const envSync = { MOCK_ENTE_MODE: "sync-updated" };
  const syncRun = runEnte(mock, M.cliSyncArgs(""), envSync);
  const synced = M.parseEnteList(syncRun.stdout, syncRun.status, false, false, syncRun.stderr);
  assert.equal(synced.ok, true);
  assert.equal(synced.entries.length, 9);

  let result = synced;
  const now = Math.floor(Date.now() / 1000);
  for (const job of M.initialJobs(result.entries)) {
    assert.equal(job.id === IDS.newSync || job.id === IDS.github1 || result.entries.some((e) => e.id === job.id), true);
    const v = runEnte(mock, ["auth", "code", "view", job.id, "--json", "--offline", "--no-input"], envSync);
    const view = M.parseEnteView(v.stdout, v.status, false, false, v.stderr, job.id, now);
    if (view.ok)
      result = { ...result, entries: M.applyView(result.entries, job.id, view, now, false) };
  }

  const added = result.entries.find((e) => e.id === IDS.newSync);
  assert.ok(added, "synced list must include the new account");
  assert.equal(added.name, "New Service (new@example.com)");
  assert.equal(added.state, "ok");
  assert.equal(added.code, "121212");
  assert.equal(added.validUntil > now, true);
  const st = M.codeState(added, now);
  assert.equal(st.stale, false);
  assert.equal(st.hotp, false);
  assert.equal(st.remaining > 0, true);
  assert.equal(st.remaining <= 30, true);
  // The new code is also gone from memory once its expiry passes.
  const expired = M.codeState(added, added.validUntil + 1);
  assert.equal(expired.stale, true);
  assert.equal(expired.code, "");
  // Old accounts are still present after the list swap.
  assert.equal(result.entries.some((e) => e.id === IDS.github1), true);
});

test("failed sync keeps the existing accounts and maps the error to a safe hint", () => {
  const oldRun = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "multiple" });
  const oldResult = M.parseEnteList(oldRun.stdout, oldRun.status, false, false, oldRun.stderr);
  assert.equal(oldResult.ok, true);
  const snapshot = JSON.stringify(oldResult);

  const dir = tempDir("ente-sync-fail-");
  const log = join(dir, "calls.jsonl");
  const failRun = runEnte(mock, M.cliSyncArgs(""), { MOCK_ENTE_MODE: "sync-fails", MOCK_ENTE_LOG: log });
  assert.notEqual(failRun.status, 0);
  const failed = M.parseEnteList(failRun.stdout, failRun.status, false, false, failRun.stderr);
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, "NETWORK");
  assert.deepEqual(failed.entries, []);
  const hint = M.syncErrorHint(failed.error);
  assert.match(hint, /internet connection/);
  assert.equal(JSON.stringify(failed).includes("api.ente.com"), false, "raw stderr must not leak");
  assert.equal(JSON.stringify(failed).includes("dial tcp"), false, "raw stderr must not leak");

  // Service keeps the current result unless the sync result is ok.
  const next = failed.ok ? failed : oldResult;
  assert.equal(JSON.stringify(next), snapshot);
  assert.equal(next.entries.length, 8);
  const failArgs = readCalls(log)[0];
  assert.equal(failArgs.includes("--offline"), false);
  assert.equal(failArgs.includes("--json"), true);
  assert.equal(failArgs.includes("--no-input"), true);
  assert.equal(failArgs.includes("--all"), true);
});

test("repeated clicks cannot launch concurrent sync operations", () => {
  const state = { syncing: false, running: false };
  function click() {
    if (!M.canStartSync(state.syncing, state.running)) return false;
    state.syncing = true;
    state.running = true;
    return true;
  }
  assert.equal(click(), true);
  assert.equal(click(), false);
  assert.equal(click(), false);
  assert.equal(M.canStartSync(state.syncing, state.running), false);
  // Finishing lets a later click start one new sync.
  state.syncing = false;
  state.running = false;
  assert.equal(click(), true);

  const service = readFileSync(join(pluginRoot, "Service.qml"), "utf8");
  assert.match(service, /signal syncFinished\(bool ok, string code\)/);
  assert.match(service, /if \(!Model\.canStartSync\(syncing, syncProc\.running\)\) return false;/);
  assert.match(service, /function sync\(\): bool/);
  assert.match(service, /syncProc\.command = _command\(Model\.cliSyncArgs\(accountName\)\);/);
  assert.match(service, /_startList\(\)[\s\S]*listProc\.command = _command\(Model\.cliListArgs\(accountName\)\);/);
  assert.match(service, /if \(!res\.ok\) \{\s*_runEpoch = _epoch;\s*_resumeWork\(\);\s*syncFinished\(false/);
  assert.match(service, /if \(syncing\) return;/);
  assert.match(service, /syncTimeoutMs: 30000/);
  assert.equal(service.includes("ente auth sync"), false, "must not invent an ente auth sync subcommand");
});

test("Sync UI and diagnostics UI are wired with safe contrast text", () => {
  const popout = readFileSync(join(pluginRoot, "Popout.qml"), "utf8");
  assert.match(popout, /text: "sync"/);
  assert.match(popout, /MaterialIcon \{\s*id: syncIcon/);
  assert.match(popout, /RotationAnimator \{[\s\S]*running: svc\.syncing/);
  assert.match(popout, /enabled: !svc\.syncing/);
  assert.match(popout, /if \(svc\.syncing\) return;/);
  assert.match(popout, /svc\.sync\(\);/);
  assert.match(popout, /visible: svc\.syncing/);
  assert.match(popout, /qsTr\("Syncing accounts…"\)/);
  assert.match(popout, /qsTr\("Synced\. Accounts are up to date\."\)/);
  assert.match(popout, /Model\.syncErrorHint\(code\)/);
  assert.match(popout, /onSyncFinished\(ok, code\)/);
  assert.match(popout, /root\.nowSec = Date\.now\(\) \/ 1000;/);
  // Diagnostics entry point stays; Open Ente Auth is removed.
  assert.match(popout, /text: qsTr\("Run Diagnostics"\)/);
  assert.match(popout, /Diagnostics \{/);
  assert.equal(/Open Ente Auth/.test(popout), false);
  assert.equal(/openApp/.test(popout), false);
  assert.equal(/"ente-auth"/.test(popout), false);
  assert.equal(/execDetached/.test(popout), false);

  const diagnostics = readFileSync(join(pluginRoot, "Diagnostics.qml"), "utf8");
  assert.match(diagnostics, /readonly property color textColor: Model\.contrastTextColor\(Colours\.tPalette\.m3surface\)/);
  assert.match(diagnostics, /text: qsTr\("Setup Diagnostics"\)/);
  assert.match(diagnostics, /text: qsTr\("Run Diagnostics Again"\)/);
  assert.equal(/Colours\.palette\.m3onSurfaceVariant/.test(diagnostics), false, "diagnostics text must use contrast color");
  assert.equal((diagnostics.match(/color: root\.textColor/g) || []).length >= 10, true);
  assert.equal(/Open Ente Auth|openApp|ente-auth/.test(diagnostics), false);

  // Backend diagnostics remain available for tests and maintenance.
  assert.equal(existsSync(diagScript), true);
  assert.equal((statSync(diagScript).mode & 0o111) !== 0, true);

  // All QML files keep balanced delimiters.
  for (const file of ["Popout.qml", "Diagnostics.qml", "Service.qml", "AccountRow.qml", "BarWidget.qml", "Clipboard.qml", "EnteBridge.qml", "EntePaths.qml", "ViewWorker.qml", "main.qml"]) {
    const text = readFileSync(join(pluginRoot, file), "utf8");
    const stripped = text.replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const stack = [];
    const pairs = { "}": "{", "]": "[", ")": "(" };
    for (const ch of stripped) {
      if (ch === "{" || ch === "[" || ch === "(") stack.push(ch);
      else if (pairs[ch]) assert.equal(stack.pop(), pairs[ch], `unbalanced ${ch} in ${file}`);
    }
    assert.equal(stack.length, 0, `unbalanced delimiters in ${file}`);
    assert.match(text, /^import QtQuick/m, `${file} must import QtQuick`);
  }
  assert.equal(M.contrastTextColor("#191114"), "#ffffff");
  assert.equal(M.contrastTextColor("#fafafa"), "#000000");
});
