import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const testsDir = fileURLToPath(new URL(".", import.meta.url));
const pluginRoot = fileURLToPath(new URL("../", import.meta.url));
const runScript = join(pluginRoot, "bin", "ente-run");
const clipcheck = join(pluginRoot, "bin", "ente-clipcheck");
const mock = join(testsDir, "mock-ente");

const names = [
  "parseEnteList", "parseEnteView", "initialJobs", "dueJobs", "applyView", "applyViewError",
  "codeState", "normalizeList", "entryLabel", "entryKey", "addLabel", "removeLabel",
  "cliListArgs", "cliViewArgs", "isFatalError", "errorHint", "formatCode", "countHotp"
];
const source = readFileSync(join(pluginRoot, "Model.js"), "utf8").replace(/^\.pragma library\s*$/m, "");
const M = new Function(source + "\nreturn { " + names.join(", ") + " };")();

const IDS = {
  github1: "11111111-1111-4111-8111-111111111111",
  github2: "22222222-2222-4222-8222-222222222222",
  steam: "33333333-3333-4333-8333-333333333333",
  hotp: "44444444-4444-4444-8444-444444444444",
  bank: "55555555-5555-4555-8555-555555555555",
  expired: "66666666-6666-4666-8666-666666666666",
  broken: "77777777-7777-4777-8777-777777777777",
  badJson: "88888888-8888-4888-8888-888888888888"
};

function runEnte(cli, args, env = {}) {
  return spawnSync(runScript, [cli, ...args], {
    encoding: "utf8",
    timeout: 5000,
    env: { ...process.env, ...env }
  });
}

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test("missing Ente CLI exits 127 and becomes CLI_MISSING", () => {
  const r = runEnte("/nonexistent/ente-cli", M.cliListArgs(""));
  assert.equal(r.status, 127);
  const parsed = M.parseEnteList(r.stdout, r.status, false, false, r.stderr);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error.code, "CLI_MISSING");
  assert.match(M.errorHint(parsed.error), /set its full path in the plugin settings/);
});

test("ente-run with no CLI argument exits 127", () => {
  const r = spawnSync(runScript, [], { encoding: "utf8", timeout: 5000 });
  assert.equal(r.status, 127);
});

test("not logged in CLI shows a setup hint with the login command", () => {
  const r = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "not-authenticated" });
  assert.equal(r.status, 1);
  assert.equal(r.stdout.trim(), "");
  assert.match(r.stderr, /no accounts/);
  const parsed = M.parseEnteList(r.stdout, r.status, false, false, r.stderr);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error.code, "NOT_AUTHENTICATED");
  assert.deepEqual(parsed.entries, []);
  assert.match(M.errorHint(parsed.error), /ente account login --app auth/);
});

test("empty account list is a successful empty state", () => {
  const r = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "empty" });
  assert.equal(r.status, 0);
  const parsed = M.parseEnteList(r.stdout, r.status, false, false, r.stderr);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.entries, []);
});

test("list failures map to invalid JSON and CLI errors without leaking stderr", () => {
  const bad = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "invalid-json" });
  assert.equal(bad.status, 0);
  assert.equal(M.parseEnteList(bad.stdout, bad.status, false, false, bad.stderr).error.code, "INVALID_JSON");

  const failed = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "list-fails" });
  assert.equal(failed.status, 1);
  const p1 = M.parseEnteList(failed.stdout, failed.status, false, false, failed.stderr);
  assert.equal(p1.error.code, "CLI_FAILED");
  assert.equal(JSON.stringify(p1).includes("simulated read failure"), false);

  const old = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "unsupported" });
  const p2 = M.parseEnteList(old.stdout, old.status, false, false, old.stderr);
  assert.equal(p2.error.code, "CLI_UNSUPPORTED");
});

test("full lifecycle: list, per-id views, leading zeroes, Steam, expiry, failures", () => {
  const dir = tempDir("ente-plugin-test-");
  const log = join(dir, "calls.jsonl");
  const env = { MOCK_ENTE_MODE: "multiple", MOCK_ENTE_LOG: log };

  const listRun = runEnte(mock, M.cliListArgs(""), env);
  assert.equal(listRun.status, 0);
  let result = M.parseEnteList(listRun.stdout, listRun.status, false, false, listRun.stderr);
  assert.equal(result.ok, true);
  assert.equal(result.entries.length, 8);
  assert.equal(M.countHotp(result.entries), 1);
  assert.equal(M.entryLabel(result.entries[0]), "GitHub (alice@example.com)");

  const jobs = M.initialJobs(result.entries);
  assert.equal(jobs.length, 7);
  assert.equal(jobs.some((j) => j.id === IDS.hotp), false, "HOTP must not be requested");

  let skipped = [];
  const now = Math.floor(Date.now() / 1000);
  for (const job of jobs) {
    const v = runEnte(mock, M.cliViewArgs(job.id, ""), env);
    const view = M.parseEnteView(v.stdout, v.status, false, false, v.stderr, job.id, now);
    if (view.ok) {
      result.entries = M.applyView(result.entries, job.id, view, now, false);
    } else {
      result.entries = M.applyViewError(result.entries, job.id, view.error, now, 1);
      skipped = M.addLabel(skipped, M.entryLabel(result.entries.find((e) => e.id === job.id)));
      if (job.id === IDS.broken)
        assert.equal(view.error.code, "CLI_FAILED");
      else if (job.id === IDS.badJson)
        assert.equal(view.error.code, "INVALID_JSON");
      else
        assert.fail("unexpected view failure for " + job.id);
    }
  }

  const byId = (id) => result.entries.find((e) => e.id === id);
  assert.equal(byId(IDS.github1).state, "ok");
  assert.equal(byId(IDS.github1).code, "000123");
  assert.equal(typeof byId(IDS.github1).code, "string");
  assert.equal(M.formatCode(byId(IDS.github1).code), "000 123");
  assert.equal(byId(IDS.github2).code, "654321");
  assert.equal(byId(IDS.steam).state, "ok");
  assert.equal(byId(IDS.steam).type, "steam");
  assert.equal(byId(IDS.steam).code, "7K9DF");
  assert.equal(byId(IDS.bank).code, "008008");
  assert.equal(byId(IDS.expired).state, "expired");
  assert.equal(byId(IDS.expired).code, "", "expired OTP must not be retained");
  assert.equal(byId(IDS.broken).state, "error");
  assert.equal(byId(IDS.badJson).state, "error");
  assert.equal(byId(IDS.hotp).state, "hotp");
  assert.equal(byId(IDS.hotp).code, "");
  assert.deepEqual(skipped.sort(), ["BadJSON (badjson@example.com)", "Broken (broken@example.com)"]);

  // The mock refuses anything but account ids, and the log proves ids were used.
  const calls = readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const listCalls = calls.filter((a) => a[2] === "list");
  const viewCalls = calls.filter((a) => a[2] === "view");
  assert.equal(listCalls.length, 1);
  assert.equal(viewCalls.length, 7);
  assert.equal(viewCalls.some((a) => a[3] === IDS.hotp), false);
  for (const a of calls) {
    assert.equal(a.includes("--json"), true);
    assert.equal(a.includes("--offline"), true);
    assert.equal(a.includes("--no-input"), true);
  }
  assert.equal(listCalls[0].includes("--all"), true);
  assert.equal(viewCalls.some((a) => a.includes("--all")), false);
  for (const a of viewCalls)
    assert.equal(Object.values(IDS).includes(a[3]), true, "view must receive an account id");
  // No OTP value may appear on any command line.
  const logText = readFileSync(log, "utf8");
  for (const otp of ["000123", "654321", "7K9DF", "008008", "999999"])
    assert.equal(logText.includes(otp), false, "OTP leaked into argv: " + otp);

  // No CLI call is needed every second: between expiries dueJobs has nothing to do for healthy entries.
  const before = M.dueJobs(result.entries, now + 1);
  for (const job of before.jobs)
    assert.equal([IDS.github1, IDS.github2, IDS.steam, IDS.bank].includes(job.id), false);

  // At expiry, exactly the healthy accounts are due, and an expiry refresh of a 60s code learns the period.
  const expiredAt = Math.max(
    byId(IDS.github1).validUntil, byId(IDS.github2).validUntil, byId(IDS.steam).validUntil, byId(IDS.bank).validUntil
  );
  const due = M.dueJobs(result.entries, expiredAt + 1);
  const dueIds = due.jobs.filter((j) => j.reason === "expiry").map((j) => j.id);
  const healthy = [IDS.bank, IDS.github1, IDS.github2, IDS.steam];
  for (const id of healthy) {
    assert.equal(dueIds.includes(id), true, "due at expiry: " + id);
    const e = due.entries.find((x) => x.id === id);
    assert.equal(e.state, "expired");
    assert.equal(e.code, "", "expired code must be cleared from memory");
  }
  const refreshedAt = expiredAt + 1;
  const next = M.parseEnteView(
    JSON.stringify({ id: IDS.github1, name: "GitHub (alice@example.com)", issuer: "GitHub", accountName: "alice@example.com", type: "totp", otp: "222222", validUntil: "1970-01-01T00:20:00Z" }),
    0, false, false, "", IDS.github1, 1000
  );
  assert.equal(next.ok, true);
  const oldValid = due.entries.find((x) => x.id === IDS.github1).validUntil;
  // Build a synthetic 60s step from the old expiry to check period learning.
  const learnedView = { ok: true, id: IDS.github1, type: "totp", otp: "222222", validUntil: oldValid + 60 };
  const learned = M.applyView(due.entries, IDS.github1, learnedView, refreshedAt, true);
  assert.equal(learned.find((x) => x.id === IDS.github1).period, 60);
  assert.equal(M.dueJobs(learned, refreshedAt + 5).jobs.some((j) => j.id === IDS.github1), false);

  // Closing the popout clears everything from memory.
  const forgotten = M.normalizeList(null);
  assert.deepEqual(forgotten.entries, []);
  assert.equal(JSON.stringify(forgotten).includes("000123"), false);
});

test("opening and closing repeatedly gives the same clean result", () => {
  for (let round = 0; round < 3; round++) {
    const listRun = runEnte(mock, M.cliListArgs(""), { MOCK_ENTE_MODE: "empty" });
    const res = M.parseEnteList(listRun.stdout, listRun.status, false, false, listRun.stderr);
    assert.equal(res.ok, true);
    assert.deepEqual(res.entries, []);
    const cleared = M.normalizeList(null);
    assert.equal(cleared.entries.length, 0);
  }
});

test("a display name is rejected by the mock and is never used as a selector", () => {
  assert.deepEqual(M.cliViewArgs(IDS.github1, ""), ["auth", "code", "view", IDS.github1, "--json", "--offline", "--no-input"]);
  const r = runEnte(mock, ["auth", "code", "view", "GitHub (alice@example.com)", "--json", "--offline", "--no-input"], { MOCK_ENTE_MODE: "multiple" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /expected an account id/);
});

test("account setting is passed after the subcommand and sanitized", () => {
  const r = runEnte(mock, M.cliListArgs("personal"), { MOCK_ENTE_MODE: "empty" });
  assert.equal(r.status, 0);
  assert.equal(M.cliListArgs("personal").includes("--account"), true);
  assert.equal(M.cliListArgs("personal")[M.cliListArgs("personal").indexOf("--account") + 1], "personal");
  const bad = M.cliListArgs("--offline");
  assert.equal(bad.includes("--offline"), true);
  assert.equal(bad.filter((x) => x === "--offline").length, 1);
  assert.equal(bad.includes("--account"), false);
});

test("ente-run finds a bare command on PATH and expands ~/ paths", () => {
  const dir = tempDir("ente-plugin-path-");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const link = join(bin, "ente");
  symlinkSync(mock, link);
  const viaPath = runEnte("ente", M.cliListArgs(""), {
    MOCK_ENTE_MODE: "empty",
    PATH: bin + ":" + process.env.PATH
  });
  assert.equal(viaPath.status, 0);
  assert.equal(JSON.parse(viaPath.stdout).length, 0);

  const home = join(dir, "home");
  mkdirSync(join(home, "bin"), { recursive: true });
  const local = join(home, "bin", "ente");
  copyFileSync(mock, local);
  chmodSync(local, 0o755);
  const viaHome = runEnte("~/bin/ente", M.cliListArgs(""), {
    MOCK_ENTE_MODE: "empty",
    HOME: home
  });
  assert.equal(viaHome.status, 0);
  assert.equal(JSON.parse(viaHome.stdout).length, 0);
});

test("clipboard check matches TOTP and Steam codes and never prints them", () => {
  const dir = tempDir("ente-plugin-clip-");
  const fakeBin = join(dir, "bin");
  mkdirSync(fakeBin);
  const fakeWlPaste = join(fakeBin, "wl-paste");
  writeFileSync(fakeWlPaste, "#!/bin/sh\nprintf '%s' \"$FAKE_CLIP\"\n");
  chmodSync(fakeWlPaste, 0o755);
  const env = (clip) => ({
    ...process.env,
    PATH: fakeBin + ":" + process.env.PATH,
    FAKE_CLIP: clip
  });
  const check = (want, clip) => {
    const r = spawnSync(clipcheck, [], { input: want, encoding: "utf8", timeout: 5000, env: env(clip) });
    return { out: r.stdout.trim(), stderr: r.stderr, code: r.status };
  };
  assert.equal(check("000123", "000123").out, "match");
  assert.equal(check("000123", "0001234").out, "nomatch");
  assert.equal(check("000123", "999999").out, "nomatch");
  assert.equal(check("7K9DF", "7K9DF").out, "match");
  assert.equal(check("7K9DF", "7k9df").out, "nomatch");
  const r = spawnSync(clipcheck, [], { input: "000123", encoding: "utf8", timeout: 5000, env: env("000123") });
  assert.equal(r.stdout.includes("000123"), false);
  const missing = spawnSync(clipcheck, [], { input: "000123", encoding: "utf8", timeout: 5000, env: { PATH: "/nonexistent" } });
  assert.equal(missing.stdout.trim(), "DEPS_MISSING wl-paste");
});
