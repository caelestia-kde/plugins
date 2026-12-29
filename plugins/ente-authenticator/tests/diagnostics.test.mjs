import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync,
  statSync, symlinkSync, writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const testsDir = fileURLToPath(new URL(".", import.meta.url));
const pluginRoot = fileURLToPath(new URL("../", import.meta.url));
const diagScript = join(pluginRoot, "bin", "ente-diag");
const mock = join(testsDir, "mock-ente");

const names = ["parseDiag", "buildDiagnostics", "buildDiagnosticsFromRaw", "statusLabel"];
const source = readFileSync(join(pluginRoot, "Model.js"), "utf8").replace(/^\.pragma library\s*$/m, "");
const M = new Function(source + "\nreturn { " + names.join(", ") + " }")();

const SETTINGS = { cliPath: "ente", accountName: "", sortMode: "recent", closeOnCopy: true, toastOnCopy: true, clipboardClearSec: 20 };
const QML_OK = { loaded: true, registered: true };

// Fake account data, OTP values, ids and tokens from the mock CLI. None of
// these may appear in the helper output, the report or any CLI argument log.
const SECRETS = [
  "000123", "654321", "7K9DF", "008008", "999999", "123456",
  "alice@example.com", "fake@example.invalid", "me@example.net", "example.com",
  "11111111-1111-4111-8111-111111111111", "99999999-9999-4999-8999-999999999999",
  "7K9DF", "SECRET_TOKEN_123"
];

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function check(res, id) {
  return res.checks.find((c) => c.id === id);
}

function assertNoSecrets(text, where) {
  for (const secret of SECRETS)
    assert.equal(text.includes(secret), false, `${where} leaked: ${secret}`);
}

function makeClipTools(dir, opts = {}) {
  const bin = join(dir, opts.name || "clipbin");
  mkdirSync(bin, { recursive: true });
  const copy = join(bin, "wl-copy");
  writeFileSync(copy, "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"${FAKE_CLIP_LOG:-/dev/null}\"\ncat >/dev/null\n");
  chmodSync(copy, opts.copyExec === false ? 0o644 : 0o755);
  const paste = join(bin, "wl-paste");
  const body = opts.failTypes === true
    ? "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"${FAKE_PASTE_LOG:-/dev/null}\"\nexit 1\n"
    : "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"${FAKE_PASTE_LOG:-/dev/null}\"\nif [ \"$1\" = \"--list-types\" ]; then printf 'text/plain;charset=utf-8\\n'; exit 0; fi\nprintf 'clipboard text not needed by diagnostics\\n'\n";
  writeFileSync(paste, body);
  chmodSync(paste, opts.pasteExec === false ? 0o644 : 0o755);
  return bin;
}

function clipEnv(dir, clipbin, extra = {}) {
  return {
    PATH: clipbin + ":" + process.env.PATH,
    WAYLAND_DISPLAY: "wayland-0",
    FAKE_CLIP_LOG: join(dir, "clip.log"),
    FAKE_PASTE_LOG: join(dir, "paste.log"),
    ...extra
  };
}

// Build a PATH that has the normal shell tools and node, but no wl-clipboard.
function makeRestrictedPath(dir, extraBins = []) {
  const bin = join(dir, "restricted-bin");
  mkdirSync(bin, { recursive: true });
  const tools = ["env", "sh", "pwd", "timeout", "head", "tr", "sed", "grep", "wc", "dirname", "od", "cat", "node"];
  for (const name of tools) {
    let real = null;
    if (name === "node") {
      real = process.execPath;
    } else {
      for (const d of String(process.env.PATH || "").split(":")) {
        if (!d) continue;
        const cand = join(d, name);
        if (existsSync(cand)) {
          real = cand;
          break;
        }
      }
    }
    if (real) {
      try {
        symlinkSync(real, join(bin, name));
      } catch {
        // already linked
      }
    }
  }
  return [...extraBins, bin].join(":");
}

function runDiag(cli, env = {}, opts = {}) {
  const r = spawnSync(opts.script || diagScript, [cli], {
    encoding: "utf8",
    timeout: 20000,
    env: { ...process.env, ...env }
  });
  assert.equal(r.error, undefined, "diag spawn error: " + (r.error && r.error.message));
  assert.equal(r.status, 0, `diag exited ${r.status}: ${r.stderr}`);
  return r;
}

test("diagnostics helper is executable, read-only by design and calls no changing commands", () => {
  const st = statSync(diagScript);
  assert.equal((st.mode & 0o111) !== 0, true, "ente-diag must be executable");
  const text = readFileSync(diagScript, "utf8");
  assert.match(text, /--offline/);
  assert.match(text, /--no-input/);
  assert.match(text, /--json/);
  assert.equal(/account\s+(login|logout|export|import)/.test(text), false, "diag must not log in or out");
  assert.equal(/--online/.test(text), false);
  assert.equal(/(dnf|apt|pacman|zypper)\s+install/.test(text), false, "diag must not install packages");
  assert.equal(/auth code view(?! --help)/.test(text), false, "diag must only use code view for --help");
  const diagMode = st.mode & 0o777;
  assert.equal(diagMode & 0o700, 0o700);
});

test("healthy run: all 17 checks pass, no secrets leak, clipboard is never written", () => {
  const dir = tempDir("ente-diag-healthy-");
  const clipbin = makeClipTools(dir);
  const cliLog = join(dir, "calls.jsonl");
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple", MOCK_ENTE_LOG: cliLog }));

  assert.equal(r.stdout.trim().split("\n").length, 1, "helper must print one compact JSON line");
  assertNoSecrets(r.stdout, "helper output");
  const j = JSON.parse(r.stdout);
  assert.equal(j.ok, true);
  assert.deepEqual(j.cli, { found: true, isFile: true, executable: true, version: "0.4.10", versionOk: true, helpList: true, helpView: true });
  assert.deepEqual(j.auth, { status: "ok", login: "in" });
  assert.deepEqual(j.clipboard, { wlCopy: true, wlCopyExec: true, wlPaste: true, wlPasteExec: true, wayland: true, reachable: true });
  assert.deepEqual(j.deps, { sh: true, timeout: true, od: true, tr: true, head: true });
  assert.equal(j.plugin.scriptsOk, true);
  assert.equal(j.plugin.filesOk, true);
  assert.equal(j.plugin.missingFiles, "");
  assert.equal(j.plugin.metadataOk, true);
  const metaVersion = JSON.parse(readFileSync(join(pluginRoot, "metadata.json"), "utf8")).version;
  assert.equal(j.plugin.metadataVersion, metaVersion);
  assert.equal(j.plugin.idOk, true);
  assert.equal(j.plugin.capabilitiesOk, true);

  // Read-only checks: wl-copy is never run, wl-paste only lists types.
  assert.equal(existsSync(join(dir, "clip.log")), false, "diagnostics must not write the clipboard");
  assert.equal(readFileSync(join(dir, "paste.log"), "utf8").trim(), "--list-types");

  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(res.checks.length, 17);
  assert.equal(res.summary.passed, 17);
  assert.equal(res.summary.warning, 0);
  assert.equal(res.summary.failed, 0);
  assert.equal(res.summary.notTested, 0);
  assert.equal(res.summary.overall, "passed");
  assert.equal(res.summary.overallText, "Setup is ready");
  assert.equal(res.report.includes("Plugin version: " + metaVersion), true);
  assert.match(res.report, /Ente CLI version: 0\.4\.10/);
  assert.match(res.report, /Summary: 17 passed, 0 warning\(s\), 0 failed, 0 not tested/);
  assertNoSecrets(res.report, "report");
  assertNoSecrets(JSON.stringify(res), "diagnostics result");

  // The CLI was called only with read-only, offline, non-interactive flags.
  const calls = readFileSync(cliLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const joined = calls.map((a) => a.join(" "));
  assert.equal(joined.includes("--version"), true);
  assert.equal(joined.includes("auth code list --help"), true);
  assert.equal(joined.includes("auth code view --help"), true);
  assert.equal(joined.includes("account list --json --offline --no-input"), true);
  assert.equal(joined.includes("auth code list --json --offline --no-input --all"), true);
  for (const a of calls) {
    if (a[0] === "account" || (a[0] === "auth" && !a.includes("--help"))) {
      assert.equal(a.includes("--offline"), true, "offline flag missing: " + a.join(" "));
      assert.equal(a.includes("--no-input"), true, "no-input flag missing: " + a.join(" "));
    }
    if (a[0] === "account")
      assert.equal(a.includes("--json"), true);
    if (a[0] === "auth" && a[2] === "view")
      assert.equal(a[3], "--help", "diagnostics must not request any code");
    for (const bad of ["login", "logout", "export", "import", "remove", "delete", "clear"])
      assert.equal(a.includes(bad), false, "unexpected CLI action: " + a.join(" "));
  }
  const logText = readFileSync(cliLog, "utf8");
  assertNoSecrets(logText, "CLI argv log");
});

test("old Go CLI fails the version and command checks and is reported safely", () => {
  const dir = tempDir("ente-diag-old-");
  const clipbin = makeClipTools(dir);
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "old-cli" }));
  const j = JSON.parse(r.stdout);
  assert.equal(j.cli.version, "0.3.9");
  assert.equal(j.cli.versionOk, false);
  assert.equal(j.cli.helpList, false);
  assert.equal(j.cli.helpView, false);
  assert.deepEqual(j.auth, { status: "unsupported", login: "out" });

  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "cli_version").status, "failed");
  assert.match(check(res, "cli_version").explanation, /0\.3\.9 is older than 0\.4\.10/);
  assert.equal(check(res, "cli_commands").status, "failed");
  assert.match(check(res, "cli_commands").fix, /old Go CLI/);
  assert.equal(check(res, "cli_login").status, "failed");
  assert.equal(check(res, "auth_data").status, "not_tested");
  assert.equal(check(res, "account_list").status, "not_tested");
  assert.equal(res.summary.failed, 3);
  assert.equal(res.summary.warning, 0);
  assert.equal(res.summary.notTested, 2);
  assert.equal(res.summary.passed, 12);
  assert.match(res.report, /0\.3\.9/);
  assertNoSecrets(res.report, "old-cli report");
});

test("not logged in fails login and does not look like an empty account list", () => {
  const dir = tempDir("ente-diag-auth-");
  const clipbin = makeClipTools(dir);
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "not-authenticated" }));
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.auth, { status: "not_authenticated", login: "out" });
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "cli_login").status, "failed");
  assert.match(check(res, "cli_login").fix, /ente account login --app auth/);
  assert.equal(check(res, "auth_data").status, "not_tested");
  assert.equal(check(res, "account_list").status, "not_tested");
  assert.equal(check(res, "wl_copy_installed").status, "passed");
  assert.equal(res.summary.failed, 1);
  assert.equal(res.summary.warning, 0);
  assert.equal(res.report.includes("account list is empty"), false);
  assert.match(res.report, /\[Failed\] Ente login/);
  assertNoSecrets(res.report, "not-authenticated report");
});

test("logged in with an empty account list gives warnings, not an auth failure", () => {
  const dir = tempDir("ente-diag-empty-");
  const clipbin = makeClipTools(dir);
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "empty" }));
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.auth, { status: "empty", login: "in" });
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "cli_login").status, "passed");
  assert.equal(check(res, "auth_data").status, "warning");
  assert.match(check(res, "auth_data").explanation, /no codes to show/);
  assert.equal(check(res, "account_list").status, "warning");
  assert.match(check(res, "account_list").explanation, /account list is empty/);
  assert.equal(res.summary.failed, 0);
  assert.equal(res.summary.warning, 2);
  assert.equal(res.summary.passed, 15);
  assert.equal(res.summary.overallText, "Setup works with warnings");
  assert.equal(res.report.includes("No logged-in Ente account"), false);
  assertNoSecrets(res.report, "empty report");
});

test("CLI stderr with a fake token is classified but never printed", () => {
  const dir = tempDir("ente-diag-secret-");
  const clipbin = makeClipTools(dir);
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "secret-error" }));
  assert.equal(r.stdout.includes("SECRET_TOKEN_123"), false);
  assert.equal(r.stdout.includes("fake@example.invalid"), false);
  assert.equal(r.stderr, "");
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.auth, { status: "not_authenticated", login: "out" });
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "cli_login").status, "failed");
  assertNoSecrets(res.report, "secret-error report");
  assertNoSecrets(JSON.stringify(res), "secret-error result");
});

test("missing CLI fails the CLI and path checks and marks the rest Not tested", () => {
  const dir = tempDir("ente-diag-missing-");
  const clipbin = makeClipTools(dir);
  const r = runDiag("/nonexistent/ente-cli", clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }));
  const j = JSON.parse(r.stdout);
  assert.equal(j.cli.found, false);
  assert.equal(j.cli.isFile, false);
  assert.equal(j.cli.executable, false);
  assert.equal(j.cli.version, "");
  assert.deepEqual(j.auth, { status: "missing", login: "unknown" });

  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "cli_found").status, "failed");
  assert.equal(check(res, "cli_path_setting").status, "failed");
  for (const id of ["cli_permissions", "cli_version", "cli_commands", "cli_login", "auth_data", "account_list"])
    assert.equal(check(res, id).status, "not_tested", id);
  assert.equal(check(res, "wl_copy_installed").status, "passed");
  assert.equal(check(res, "clipboard_available").status, "passed");
  assert.equal(check(res, "plugin_registration").status, "passed");
  assert.equal(res.summary.failed, 2);
  assert.equal(res.summary.warning, 0);
  assert.equal(res.summary.notTested, 6);
  assert.equal(res.summary.passed, 9);
  assert.equal(res.summary.overallText, "Setup has problems");
  assert.match(check(res, "cli_found").fix, /set the full path of the ente executable/);
});

test("non-executable CLI and non-file CLI path fail the permissions check", () => {
  const dir = tempDir("ente-diag-perm-");
  const clipbin = makeClipTools(dir);
  const noExec = join(dir, "ente-noexec");
  copyFileSync(mock, noExec);
  chmodSync(noExec, 0o644);
  const r1 = runDiag(noExec, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }));
  const j1 = JSON.parse(r1.stdout);
  assert.equal(j1.cli.found, true);
  assert.equal(j1.cli.isFile, true);
  assert.equal(j1.cli.executable, false);
  assert.equal(j1.cli.version, "");
  assert.deepEqual(j1.auth, { status: "missing", login: "unknown" });
  const res1 = M.buildDiagnostics(M.parseDiag(r1.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res1, "cli_found").status, "passed");
  assert.equal(check(res1, "cli_permissions").status, "failed");
  assert.match(check(res1, "cli_permissions").fix, /chmod \+x/);
  assert.equal(check(res1, "cli_version").status, "not_tested");
  assert.equal(check(res1, "cli_commands").status, "not_tested");
  assert.equal(check(res1, "cli_login").status, "not_tested");
  assert.equal(check(res1, "auth_data").status, "not_tested");
  assert.equal(check(res1, "account_list").status, "not_tested");
  assert.equal(check(res1, "cli_path_setting").status, "passed");
  assert.equal(res1.summary.failed, 1);
  assert.equal(res1.summary.notTested, 5);

  // A directory is found but is not a regular file.
  const dirPath = join(dir, "fake-ente-dir");
  mkdirSync(dirPath);
  const r2 = runDiag(dirPath, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }));
  const j2 = JSON.parse(r2.stdout);
  assert.equal(j2.cli.found, true);
  assert.equal(j2.cli.isFile, false);
  assert.deepEqual(j2.auth, { status: "missing", login: "unknown" });
  const res2 = M.buildDiagnostics(M.parseDiag(r2.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res2, "cli_permissions").status, "failed");
  assert.match(check(res2, "cli_permissions").explanation, /not a regular file/);
  assert.equal(res2.summary.failed, 1);
});

test("CLI path supports ~/ expansion and bare command lookup on PATH", () => {
  const dir = tempDir("ente-diag-path-");
  const clipbin = makeClipTools(dir);
  const home = join(dir, "home");
  mkdirSync(join(home, "bin"), { recursive: true });
  const local = join(home, "bin", "ente");
  copyFileSync(mock, local);
  chmodSync(local, 0o755);
  const r1 = runDiag("~/bin/ente", clipEnv(dir, clipbin, { HOME: home, MOCK_ENTE_MODE: "multiple" }));
  const j1 = JSON.parse(r1.stdout);
  assert.equal(j1.cli.found, true);
  assert.equal(j1.cli.executable, true);
  assert.equal(j1.cli.version, "0.4.10");
  assert.deepEqual(j1.auth, { status: "ok", login: "in" });

  const enteBin = join(dir, "entebin");
  mkdirSync(enteBin);
  symlinkSync(mock, join(enteBin, "ente"));
  const env2 = clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" });
  env2.PATH = clipbin + ":" + enteBin + ":" + process.env.PATH;
  const r2 = runDiag("ente", env2);
  const j2 = JSON.parse(r2.stdout);
  assert.equal(j2.cli.found, true);
  assert.equal(j2.cli.executable, true);
  assert.equal(j2.cli.version, "0.4.10");
  assert.deepEqual(j2.auth, { status: "ok", login: "in" });
});

test("missing wl-clipboard fails wl-copy and warns that the clipboard is not ready", () => {
  const dir = tempDir("ente-diag-noclip-");
  const path = makeRestrictedPath(dir);
  const r = runDiag(mock, {
    PATH: path,
    WAYLAND_DISPLAY: "wayland-0",
    MOCK_ENTE_MODE: "multiple",
    FAKE_CLIP_LOG: join(dir, "clip.log"),
    FAKE_PASTE_LOG: join(dir, "paste.log")
  });
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.clipboard, { wlCopy: false, wlCopyExec: false, wlPaste: false, wlPasteExec: false, wayland: true, reachable: null });
  assert.deepEqual(j.deps, { sh: true, timeout: true, od: true, tr: true, head: true });
  assert.deepEqual(j.auth, { status: "ok", login: "in" });
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "wl_copy_installed").status, "failed");
  assert.match(check(res, "wl_copy_installed").fix, /wl-clipboard package/);
  assert.equal(check(res, "wl_copy_executable").status, "not_tested");
  assert.equal(check(res, "clipboard_available").status, "warning");
  assert.equal(check(res, "cli_login").status, "passed");
  assert.equal(check(res, "auth_data").status, "passed");
  assert.equal(res.summary.passed, 14);
  assert.equal(res.summary.warning, 1);
  assert.equal(res.summary.failed, 1);
  assert.equal(res.summary.notTested, 1);
  assertNoSecrets(res.report, "missing-clipboard report");
});

test("non-executable wl-copy and wl-paste are detected without running them", () => {
  const dir = tempDir("ente-diag-clipnoexec-");
  const clipbin = makeClipTools(dir, { name: "clip-noexec", copyExec: false });
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }));
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.clipboard, { wlCopy: true, wlCopyExec: false, wlPaste: true, wlPasteExec: true, wayland: true, reachable: null });
  assert.equal(existsSync(join(dir, "clip.log")), false);
  assert.equal(existsSync(join(dir, "paste.log")), false, "wl-paste must not run without an executable wl-copy");
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "wl_copy_installed").status, "passed");
  assert.equal(check(res, "wl_copy_executable").status, "failed");
  assert.equal(check(res, "clipboard_available").status, "warning");
  assert.equal(res.summary.failed, 1);
  assert.equal(res.summary.warning, 1);
  assert.equal(res.summary.passed, 15);
});

test("missing Wayland display and unreachable clipboard only warn", () => {
  const dir = tempDir("ente-diag-wayland-");
  const clipbin = makeClipTools(dir);
  const env = clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" });
  env.WAYLAND_DISPLAY = "";
  const r1 = runDiag(mock, env);
  const j1 = JSON.parse(r1.stdout);
  assert.equal(j1.clipboard.wayland, false);
  assert.equal(j1.clipboard.reachable, null);
  assert.equal(existsSync(join(dir, "paste.log")), false, "wl-paste must not run without Wayland");
  const res1 = M.buildDiagnostics(M.parseDiag(r1.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res1, "wl_copy_installed").status, "passed");
  assert.equal(check(res1, "wl_copy_executable").status, "passed");
  assert.equal(check(res1, "clipboard_available").status, "warning");
  assert.match(check(res1, "clipboard_available").fix, /Wayland/);
  assert.equal(res1.summary.warning, 1);
  assert.equal(res1.summary.failed, 0);
  assert.equal(res1.summary.passed, 16);

  const dir2 = tempDir("ente-diag-unreach-");
  const failBin = makeClipTools(dir2, { failTypes: true });
  const r2 = runDiag(mock, clipEnv(dir2, failBin, { MOCK_ENTE_MODE: "multiple" }));
  const j2 = JSON.parse(r2.stdout);
  assert.equal(j2.clipboard.wlCopyExec, true);
  assert.equal(j2.clipboard.wlPasteExec, true);
  assert.equal(j2.clipboard.wayland, true);
  assert.equal(j2.clipboard.reachable, false);
  assert.equal(readFileSync(join(dir2, "paste.log"), "utf8").trim(), "--list-types");
  assert.equal(existsSync(join(dir2, "clip.log")), false);
  const res2 = M.buildDiagnostics(M.parseDiag(r2.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res2, "clipboard_available").status, "warning");
  assert.match(check(res2, "clipboard_available").explanation, /could not be confirmed/);
  assert.equal(res2.summary.warning, 1);
  assert.equal(res2.summary.failed, 0);
});

test("a missing plugin file fails the registration check and is named safely", () => {
  const dir = tempDir("ente-diag-files-");
  const clipbin = makeClipTools(dir);
  const copyRoot = join(dir, "ente-authenticator");
  cpSync(pluginRoot, copyRoot, { recursive: true });
  rmSync(join(copyRoot, "Diagnostics.qml"));
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }), { script: join(copyRoot, "bin", "ente-diag") });
  const j = JSON.parse(r.stdout);
  assert.equal(j.plugin.scriptsOk, true);
  assert.equal(j.plugin.filesOk, false);
  assert.equal(j.plugin.missingFiles, "Diagnostics.qml");
  assert.equal(j.plugin.metadataOk, true);
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "backend_scripts").status, "passed");
  assert.equal(check(res, "plugin_registration").status, "failed");
  assert.match(check(res, "plugin_registration").explanation, /Missing: Diagnostics\.qml\./);
  assert.match(check(res, "plugin_registration").fix, /Install from URL/);
  assert.equal(res.summary.failed, 1);
});

test("missing metadata.json fails metadata, capability and registration checks", () => {
  const dir = tempDir("ente-diag-meta-");
  const clipbin = makeClipTools(dir);
  const copyRoot = join(dir, "ente-authenticator");
  cpSync(pluginRoot, copyRoot, { recursive: true });
  rmSync(join(copyRoot, "metadata.json"));
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }), { script: join(copyRoot, "bin", "ente-diag") });
  const j = JSON.parse(r.stdout);
  assert.equal(j.plugin.metadataOk, false);
  assert.equal(j.plugin.metadataVersion, "");
  assert.equal(j.plugin.idOk, false);
  assert.equal(j.plugin.capabilitiesOk, false);
  assert.equal(j.plugin.filesOk, false);
  assert.match(j.plugin.missingFiles, /metadata\.json/);
  const res = M.buildDiagnostics(M.parseDiag(r.stdout, 0, false, false), SETTINGS, QML_OK);
  assert.equal(check(res, "metadata_valid").status, "failed");
  assert.equal(check(res, "capabilities_declared").status, "failed");
  assert.equal(check(res, "plugin_registration").status, "failed");
  assert.equal(check(res, "backend_scripts").status, "passed");
  assert.match(res.report, /Plugin version: unknown/);
  assert.equal(res.summary.failed, 3);
});

test("diagnostics helper output builds the same report as raw parse and never includes OTPs", () => {
  const bytes = readFileSync(join(pluginRoot, "Diagnostics.qml"), "utf8");
  assert.equal(bytes.includes("copy("), false, "diagnostics view must not copy codes");
  assert.match(bytes, /"Copy Report"/);
  assert.match(bytes, /"Run Diagnostics Again"/);
  const dir = tempDir("ente-diag-raw-");
  const clipbin = makeClipTools(dir);
  const r = runDiag(mock, clipEnv(dir, clipbin, { MOCK_ENTE_MODE: "multiple" }));
  const res = M.buildDiagnosticsFromRaw(r.stdout, 0, false, false, SETTINGS, QML_OK);
  assert.equal(res.summary.passed, 17);
  assert.equal(res.report.includes("000 123"), false);
  assertNoSecrets(res.report, "raw report");
});
