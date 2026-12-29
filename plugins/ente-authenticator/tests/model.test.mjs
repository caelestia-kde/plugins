import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const names = [
  "isPlainObject", "cleanText", "cleanAccountName", "defaultPeriod", "failure", "normalizeList",
  "normalizeEntry", "classifyError", "parseEnteList", "parseValidUntil", "isOtp", "isCode",
  "parseEnteView", "initialJobs", "dueJobs", "applyView", "applyViewError", "isFatalError",
  "entryKey", "entryTitle", "entrySubtitle", "entryLabel", "countHotp", "codeState", "formatCode",
  "addLabel", "removeLabel", "matchScore", "rankEntries", "parseMap", "cleanPins", "cleanUsed",
  "limitPins", "limitUsed", "cliListArgs", "cliViewArgs", "cliSyncArgs", "canStartSync", "syncErrorHint",
  "contrastTextColor", "errorHint",
  "sanitizeVersion", "cleanFileList", "statusLabel", "parseDiag", "diagSettingIssues", "summarizeChecks",
  "diagnosticReport", "diagErrorInfo", "buildDiagnostics", "buildDiagnosticsFromRaw"
];
const source = readFileSync(new URL("../Model.js", import.meta.url), "utf8").replace(/^\.pragma library\s*$/m, "");
const M = new Function(source + "\nreturn { " + names.join(", ") + " };")();

const LIST = [
  { id: "id-1", name: "GitHub (alice@example.com)", issuer: "GitHub", accountName: "alice@example.com", type: "totp" },
  { id: "id-2", name: "GitHub (alice@example.com)", issuer: "GitHub", accountName: "alice@example.com", type: "totp" },
  { id: "id-3", name: "Steam (gamer)", issuer: "Steam", accountName: "gamer", type: "steam" },
  { id: "id-4", name: "Example HOTP", issuer: "Example", accountName: "hotp@example.com", type: "hotp" }
];

function listOK(data = LIST) {
  return M.parseEnteList(JSON.stringify(data), 0, false, false, "");
}

function viewJSON(over = {}) {
  return JSON.stringify({
    id: "id-1", name: "GitHub (alice@example.com)", issuer: "GitHub",
    accountName: "alice@example.com", type: "totp", otp: "000123",
    validUntil: "2026-10-22T10:30:30Z", ...over
  });
}

test("isCode accepts digits up to 10 and 5-character Steam codes only", () => {
  assert.equal(M.isCode("000123"), true);
  assert.equal(M.isCode("1"), true);
  assert.equal(M.isCode("1234567890"), true);
  assert.equal(M.isCode("7K9DF"), true);
  assert.equal(M.isCode(""), false);
  assert.equal(M.isCode("12345678901"), false);
  assert.equal(M.isCode("12 34"), false);
  assert.equal(M.isCode("12a456"), false);
  assert.equal(M.isCode("7k9df"), false);
  assert.equal(M.isCode(null), false);
  assert.equal(M.isCode(undefined), false);
});

test("isOtp keeps Steam codes separate from TOTP digits", () => {
  assert.equal(M.isOtp("totp", "000123"), true);
  assert.equal(M.isOtp("totp", "7K9DF"), false);
  assert.equal(M.isOtp("steam", "7K9DF"), true);
  assert.equal(M.isOtp("steam", "12345"), true);
  assert.equal(M.isOtp("steam", "1234"), false);
  assert.equal(M.isOtp("totp", 123456), false);
});

test("formatCode groups 6 and 8 digit codes and keeps lead zeroes", () => {
  assert.equal(M.formatCode("000123"), "000 123");
  assert.equal(M.formatCode("00001234"), "0000 1234");
  assert.equal(M.formatCode("1234567"), "1234567");
  assert.equal(M.formatCode("7K9DF"), "7K9DF");
  assert.equal(M.formatCode(" 000 123 "), "000 123");
  assert.equal(M.formatCode(null), "");
});

test("parseEnteList returns entries, marks HOTP without a code, dedupes ids", () => {
  const r = listOK([...LIST, LIST[0]]);
  assert.equal(r.ok, true);
  assert.equal(r.entries.length, 4);
  assert.equal(r.entries[0].state, "loading");
  assert.equal(r.entries[3].type, "hotp");
  assert.equal(r.entries[3].state, "hotp");
  assert.equal(r.entries[0].code, "");
  assert.equal(r.entries[0].validUntil, 0);
  assert.equal(r.entries[0].period, 30);
  assert.equal(r.entries[0].account, "alice@example.com");
  assert.equal(M.entryKey(r.entries[0]), "id:id-1");
  assert.notEqual(M.entryKey(r.entries[0]), M.entryKey(r.entries[1]));
});

test("parseEnteList handles an empty list as success", () => {
  const r = listOK([]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.entries, []);
  assert.equal(r.error, null);
});

test("parseEnteList maps invalid JSON and bad shapes to distinct errors", () => {
  assert.equal(M.parseEnteList("not json", 0, false, false, "").error.code, "INVALID_JSON");
  assert.equal(M.parseEnteList("", 0, false, false, "").error.code, "CLI_FAILED");
  assert.equal(M.parseEnteList("{}", 0, false, false, "").error.code, "INVALID_RESPONSE");
  assert.equal(M.parseEnteList("[1,2,3]", 0, false, false, "").error.code, "INVALID_RESPONSE");
  assert.equal(M.parseEnteList("[{\"id\":\"a\"}]", 0, false, false, "").ok, true);
});

test("parseEnteList maps timeouts, crashes, missing CLI and stderr classes", () => {
  assert.equal(M.parseEnteList("", 0, false, true, "").error.code, "CLI_TIMEOUT");
  assert.equal(M.parseEnteList("", 139, true, false, "").error.code, "CLI_CRASHED");
  assert.equal(M.parseEnteList("", 127, false, false, "").error.code, "CLI_MISSING");
  assert.equal(M.parseEnteList("", 126, false, false, "").error.code, "CLI_MISSING");
  assert.equal(M.parseEnteList("", 1, false, false, "Error: no accounts; use account login --app <APP>").error.code, "NOT_AUTHENTICATED");
  assert.equal(M.parseEnteList("", 1, false, false, "Error: no account named \"foo\"; use account list").error.code, "NOT_AUTHENTICATED");
  assert.equal(M.parseEnteList("", 1, false, false, "Error: unexpected argument 'code' found").error.code, "CLI_UNSUPPORTED");
  assert.equal(M.parseEnteList("", 1, false, false, "Error: offline data missing").error.code, "NO_LOCAL_DATA");
  assert.equal(M.parseEnteList("", 1, false, false, "Error: something else").error.code, "CLI_FAILED");
});

test("parseEnteView keeps OTP as a string with leading zeroes and parses validUntil", () => {
  const r = M.parseEnteView(viewJSON(), 0, false, false, "", "id-1", 100);
  assert.equal(r.ok, true);
  assert.equal(r.otp, "000123");
  assert.equal(typeof r.otp, "string");
  assert.equal(r.type, "totp");
  assert.equal(r.validUntil, Date.parse("2026-10-22T10:30:30Z") / 1000);
});

test("parseEnteView accepts a Steam code and rejects HOTP", () => {
  const steam = M.parseEnteView(viewJSON({ type: "steam", otp: "7K9DF" }), 0, false, false, "", "id-1", 100);
  assert.equal(steam.ok, true);
  assert.equal(steam.type, "steam");
  const hotp = M.parseEnteView(viewJSON({ type: "hotp" }), 0, false, false, "", "id-1", 100);
  assert.equal(hotp.ok, false);
  assert.equal(hotp.error.code, "HOTP_UNSUPPORTED");
});

test("parseEnteView rejects wrong IDs, bad JSON, bad OTP and bad expiry", () => {
  assert.equal(M.parseEnteView(viewJSON(), 0, false, false, "", "id-2", 100).error.code, "ID_MISMATCH");
  assert.equal(M.parseEnteView("garbage", 0, false, false, "", "id-1", 100).error.code, "INVALID_JSON");
  assert.equal(M.parseEnteView("[]", 0, false, false, "", "id-1", 100).error.code, "INVALID_RESPONSE");
  assert.equal(M.parseEnteView(viewJSON({ otp: "" }), 0, false, false, "", "id-1", 100).error.code, "INVALID_OTP");
  assert.equal(M.parseEnteView(viewJSON({ otp: "12-34" }), 0, false, false, "", "id-1", 100).error.code, "INVALID_OTP");
  assert.equal(M.parseEnteView(viewJSON({ otp: 123456 }), 0, false, false, "", "id-1", 100).error.code, "INVALID_OTP");
  assert.equal(M.parseEnteView(viewJSON({ validUntil: "tomorrow" }), 0, false, false, "", "id-1", 100).error.code, "INVALID_EXPIRY");
  assert.equal(M.parseEnteView(viewJSON({ validUntil: 123 }), 0, false, false, "", "id-1", 100).error.code, "INVALID_EXPIRY");
  assert.equal(M.parseEnteView("", 1, false, false, "Error: broken", "id-1", 100).error.code, "CLI_FAILED");
  assert.equal(M.parseEnteView("", 0, false, true, "", "id-1", 100).error.code, "VIEW_TIMEOUT");
  assert.equal(M.parseEnteView("", 127, false, false, "", "id-1", 100).error.code, "CLI_MISSING");
});

test("parseValidUntil only accepts UTC timestamps", () => {
  assert.equal(M.parseValidUntil("2026-10-22T10:30:30Z"), Date.parse("2026-10-22T10:30:30Z") / 1000);
  assert.equal(Number.isNaN(M.parseValidUntil("10:30:30")), true);
  assert.equal(Number.isNaN(M.parseValidUntil(null)), true);
  assert.equal(Number.isNaN(M.parseValidUntil("nope")), true);
});

test("initialJobs asks only for TOTP and Steam accounts", () => {
  const r = listOK();
  const ids = M.initialJobs(r.entries).map((j) => j.id);
  assert.deepEqual(ids, ["id-1", "id-2", "id-3"]);
  assert.equal(ids.includes("id-4"), false);
});

test("applyView stores the code, expires stale results and clears expired OTPs", () => {
  const now = 1000;
  let entries = listOK().entries;
  const ok = M.parseEnteView(viewJSON({ validUntil: "1970-01-01T00:16:50Z" }), 0, false, false, "", "id-1", now + 20); // 1010s
  assert.equal(ok.ok, true);
  entries = M.applyView(entries, "id-1", ok, now, false);
  assert.equal(entries[0].state, "ok");
  assert.equal(entries[0].code, "000123");
  assert.equal(entries[0].period, 30);

  const st = M.codeState(entries[0], now);
  assert.equal(st.code, "000123");
  assert.equal(st.stale, false);
  assert.equal(st.remaining, 10);

  const due = M.dueJobs(entries, now + 5);
  assert.equal(due.jobs.length, 0);
  assert.equal(due.changed, false);

  const expiry = M.dueJobs(entries, 1010);
  assert.equal(expiry.changed, true);
  assert.deepEqual(expiry.jobs, [{ id: "id-1", reason: "expiry" }]);
  assert.equal(expiry.entries[0].state, "expired");
  assert.equal(expiry.entries[0].code, "");
  assert.equal(expiry.entries[0].validUntil, 1010); // old expiry is kept only to learn the period
  assert.equal(M.codeState(expiry.entries[0], 1010).stale, true);
  assert.equal(M.codeState(expiry.entries[0], 1010).code, "");

  // An expired result coming back from the CLI is never stored as a code.
  entries = M.applyView(entries, "id-2", M.parseEnteView(viewJSON({ id: "id-2", otp: "111111", validUntil: "1970-01-01T00:00:01Z" }), 0, false, false, "", "id-2", 2000), 2000, false);
  assert.equal(entries[1].state, "expired");
  assert.equal(entries[1].code, "");
});

test("applyView learns the period on an expiry refresh, not on late refreshes", () => {
  let entries = listOK().entries;
  const first = M.parseEnteView(viewJSON({ validUntil: "1970-01-01T00:16:40Z" }), 0, false, false, "", "id-1", 1000); // 1000
  entries = M.applyView(entries, "id-1", first, 1000, false);
  assert.equal(entries[0].period, 30);
  // Next 60-second period after an expiry refresh: period becomes 60.
  const second = M.parseEnteView(viewJSON({ otp: "222222", validUntil: "1970-01-01T00:17:40Z" }), 0, false, false, "", "id-1", 1000); // 1060
  const learned = M.applyView(entries, "id-1", second, 1000, true);
  assert.equal(learned[0].period, 60);
  // A refresh much later (reopened popout) must not change the learned period.
  const third = M.parseEnteView(viewJSON({ otp: "333333", validUntil: "1970-01-01T00:20:40Z" }), 0, false, false, "", "id-1", 1000); // 1240
  const kept = M.applyView(learned, "id-1", third, 1000, false);
  assert.equal(kept[0].period, 60);
  assert.equal(kept[0].code, "333333");
});

test("applyViewError backs off exponentially and dueJobs retries only when due", () => {
  let entries = listOK().entries;
  const err = { code: "CLI_FAILED" };
  entries = M.applyViewError(entries, "id-1", err, 1000, 1);
  assert.equal(entries[0].state, "error");
  assert.equal(entries[0].code, "");
  assert.equal(entries[0].retryAt, 1005);
  assert.equal(M.dueJobs(entries, 1001).jobs.length, 0);
  assert.deepEqual(M.dueJobs(entries, 1005).jobs, [{ id: "id-1", reason: "retry" }]);

  entries = M.applyViewError(entries, "id-1", err, 1005, 2);
  assert.equal(entries[0].retryAt, 1015);
  entries = M.applyViewError(entries, "id-1", err, 1015, 3);
  assert.equal(entries[0].retryAt, 1035);
  entries = M.applyViewError(entries, "id-1", err, 1035, 20);
  assert.equal(entries[0].retryAt, 1095); // capped at 60 seconds
});

test("expired entries stay out of codeState and are cleared at once", () => {
  const entry = { id: "x", type: "totp", state: "ok", code: "000123", validUntil: 100, period: 30 };
  assert.equal(M.codeState(entry, 99.2).code, "000123");
  assert.equal(M.codeState(entry, 99.2).remaining, 1);
  assert.equal(M.codeState(entry, 100).stale, true);
  assert.equal(M.codeState(entry, 100).code, "");
  const hotp = M.codeState({ id: "h", type: "hotp", state: "hotp" }, 0);
  assert.equal(hotp.hotp, true);
  assert.equal(hotp.code, "");
  assert.equal(hotp.stale, false);
  const loading = M.codeState({ id: "l", type: "totp", state: "loading" }, 0);
  assert.equal(loading.loading, true);
  assert.equal(loading.stale, true);
  const failed = M.codeState({ id: "e", type: "totp", state: "error" }, 0);
  assert.equal(failed.error, true);
  assert.equal(failed.code, "");
});

test("isFatalError only treats setup problems as global", () => {
  for (const code of ["CLI_MISSING", "NOT_AUTHENTICATED", "NO_LOCAL_DATA", "CLI_UNSUPPORTED", "PLUGIN_PATH"])
    assert.equal(M.isFatalError({ code }), true);
  for (const code of ["CLI_FAILED", "INVALID_JSON", "VIEW_TIMEOUT", "ID_MISMATCH", "HOTP_UNSUPPORTED"])
    assert.equal(M.isFatalError({ code }), false);
  assert.equal(M.isFatalError(null), false);
});

test("duplicate account names keep separate keys, pins and recents", () => {
  const entries = listOK().entries;
  const rows = M.rankEntries(entries, "", { "id:id-2": true }, { "id:id-1": 50, "id:id-2": 60 }, "recent");
  assert.equal(rows[0].entry.id, "id-2");
  assert.equal(rows[0].pinned, true);
  assert.equal(M.entryKey(rows[0].entry), "id:id-2");
  assert.equal(M.entryKey(rows[1].entry), "id:id-1");
});

test("entry labels use issuer and account and do not repeat the account", () => {
  const entries = listOK().entries;
  assert.equal(M.entryTitle(entries[0]), "GitHub");
  assert.equal(M.entrySubtitle(entries[0]), "alice@example.com");
  assert.equal(M.entryLabel(entries[0]), "GitHub (alice@example.com)");
  assert.equal(M.entryTitle(entries[2]), "Steam");
  assert.equal(M.entrySubtitle(entries[2]), "gamer");
  const bank = M.normalizeEntry({ id: "b", name: "Bank (me)", issuer: "", accountName: "me@example.net", type: "totp" }, 0);
  assert.equal(M.entryTitle(bank), "Bank (me)");
  assert.equal(M.entrySubtitle(bank), "me@example.net");
  const noIssuer = M.normalizeEntry({ id: "n", name: "My account (me)", issuer: "", accountName: "me", type: "totp" }, 0);
  assert.equal(M.entrySubtitle(noIssuer), "");
});

test("matchScore ranks prefix > word > substring > account > fuzzy", () => {
  const e = { issuer: "Proton Mail", account: "me@example.com", name: "Proton Mail (me@example.com)" };
  assert.equal(M.matchScore(e, ""), 0);
  assert.equal(M.matchScore(e, "pro"), 0);
  assert.equal(M.matchScore(e, "mail"), 1);
  assert.equal(M.matchScore(e, "oto"), 2);
  assert.equal(M.matchScore(e, "example"), 3);
  assert.equal(M.matchScore(e, "pml"), 4);
  assert.equal(M.matchScore(e, "zzz"), -1);
  assert.equal(M.matchScore({ issuer: "", account: "me@example.net", name: "Bank (me)" }, "bank"), 0);
  assert.equal(M.matchScore({ issuer: "", account: "me@example.net", name: "Bank (me)" }, "example"), 3);
  assert.equal(M.matchScore({ issuer: "GitHub", account: "alice", name: "GitHub (alice)" }, "GITHUB"), 0);
});

test("rankEntries filters, pins, sorts and is stable for duplicates", () => {
  const entries = listOK().entries;
  const order = (rows) => rows.map((r) => r.entry.id).join(",");
  assert.equal(order(M.rankEntries(entries, "", {}, {}, "alpha")), "id-4,id-1,id-2,id-3");
  assert.equal(order(M.rankEntries(entries, "", { "id:id-3": true }, {}, "alpha")), "id-3,id-4,id-1,id-2");
  assert.equal(order(M.rankEntries(entries, "", {}, {}, "vault")), "id-1,id-2,id-3,id-4");
  assert.equal(order(M.rankEntries(entries, "", {}, { "id:id-2": 50, "id:id-3": 60 }, "recent")), "id-3,id-2,id-4,id-1");
  assert.equal(order(M.rankEntries(entries, "gamer", {}, {}, "alpha")), "id-3");
  assert.equal(order(M.rankEntries(entries, "ghb", {}, {}, "alpha")), "id-1,id-2");
  assert.equal(M.rankEntries(entries, "zzz", {}, {}, "alpha").length, 0);
  assert.deepEqual(M.rankEntries(null, "", null, null, "alpha"), []);
});

test("prefs helpers keep only safe pins and timestamps with a size limit", () => {
  assert.deepEqual(M.parseMap("not json"), {});
  assert.deepEqual(M.parseMap("[]"), {});
  assert.deepEqual(M.parseMap('{"a":1}'), { a: 1 });
  assert.deepEqual(M.cleanPins({ "id:a": true, "id:b": false, x: 1, "": true }), { "id:a": true });
  assert.deepEqual(M.cleanUsed({ a: 5, b: -1, c: 1.5, d: "9", "": 2 }), { a: 5 });
  const pins = M.limitPins({ a: true, b: true, c: true }, 2);
  assert.deepEqual(Object.keys(pins), ["a", "b"]);
  const used = M.limitUsed({ a: 1, b: 9, c: 5 }, 2);
  assert.deepEqual(used, { b: 9, c: 5 });
});

test("cli args always ask for JSON, offline, no-input and end-of-list", () => {
  assert.deepEqual(M.cliListArgs(""), ["auth", "code", "list", "--json", "--offline", "--no-input", "--all"]);
  assert.deepEqual(M.cliListArgs("  personal "), ["auth", "code", "list", "--account", "personal", "--json", "--offline", "--no-input", "--all"]);
  assert.deepEqual(M.cliListArgs("--bad"), ["auth", "code", "list", "--json", "--offline", "--no-input", "--all"]);
  assert.deepEqual(M.cliViewArgs("id-1", ""), ["auth", "code", "view", "id-1", "--json", "--offline", "--no-input"]);
  assert.deepEqual(M.cliViewArgs("id-1", "personal"), ["auth", "code", "view", "id-1", "--account", "personal", "--json", "--offline", "--no-input"]);
  assert.equal(M.cliViewArgs("id-1", "a\nb").includes("a\nb"), false);
  assert.equal(M.cleanAccountName(" team "), "team");
  assert.equal(M.cleanAccountName("-x"), "");
});

test("errorHint gives setup steps for every known failure", () => {
  assert.equal(M.errorHint(null), "");
  assert.match(M.errorHint({ code: "CLI_MISSING" }), /Ente CLI was not found.*\(CLI_MISSING\)$/);
  assert.match(M.errorHint({ code: "NOT_AUTHENTICATED" }), /ente account login --app auth.*\(NOT_AUTHENTICATED\)$/);
  assert.match(M.errorHint({ code: "NO_LOCAL_DATA" }), /sync once/);
  assert.match(M.errorHint({ code: "CLI_UNSUPPORTED" }), /0\.4\.10/);
  assert.match(M.errorHint({ code: "CLI_TIMEOUT" }), /did not answer in time/);
  assert.match(M.errorHint({ code: "NETWORK" }), /internet connection/);
  assert.match(M.errorHint({ code: "INVALID_JSON" }), /ENTE|Ente CLI returned data/);
  assert.equal(M.errorHint({ code: "WHAT", message: "plain" }), "plain");
  assert.equal(M.errorHint({ code: "WHAT" }), "WHAT");
});

test("sync list args are online and never include --offline", () => {
  assert.deepEqual(M.cliSyncArgs(""), ["auth", "code", "list", "--json", "--no-input", "--all"]);
  assert.deepEqual(M.cliSyncArgs(" personal "), ["auth", "code", "list", "--account", "personal", "--json", "--no-input", "--all"]);
  assert.deepEqual(M.cliSyncArgs("--bad"), ["auth", "code", "list", "--json", "--no-input", "--all"]);
  assert.equal(M.cliSyncArgs("").includes("--offline"), false);
  assert.equal(M.cliListArgs("").includes("--offline"), true);
  assert.equal(M.cliViewArgs("id-1", "").includes("--offline"), true);
  assert.equal(M.canStartSync(false, false), true);
  assert.equal(M.canStartSync(true, false), false);
  assert.equal(M.canStartSync(false, true), false);
  assert.equal(M.canStartSync(true, true), false);
});

test("network failures are classified and sync hints are concise and safe", () => {
  assert.equal(M.classifyError("dial tcp: lookup api.ente.com: no such host", 1).code, "NETWORK");
  assert.equal(M.classifyError("connection refused", 1).code, "NETWORK");
  assert.equal(M.classifyError("simulated read failure", 1).code, "CLI_FAILED");
  for (const code of ["PLUGIN_PATH", "CLI_MISSING", "NOT_AUTHENTICATED", "CLI_UNSUPPORTED", "NETWORK", "CLI_TIMEOUT", "CLI_CRASHED", "INVALID_JSON", "INVALID_RESPONSE"]) {
    const hint = M.syncErrorHint({ code });
    assert.match(hint, /^Sync /);
    assert.equal(hint.includes("SECRET"), false);
  }
  assert.match(M.syncErrorHint({ code: "NETWORK" }), /internet connection/);
  assert.equal(M.syncErrorHint({ code: "WHAT", message: "raw SECRET_TOKEN_123" }), "Sync failed. Your current accounts were kept");
  assert.equal(M.syncErrorHint("CLI_FAILED").includes("SECRET"), false);
});

test("contrastTextColor picks white or black from background brightness", () => {
  assert.equal(M.contrastTextColor("#000000"), "#ffffff");
  assert.equal(M.contrastTextColor("#191114"), "#ffffff");
  assert.equal(M.contrastTextColor("#ffffff"), "#000000");
  assert.equal(M.contrastTextColor("#f5f5f5"), "#000000");
  assert.equal(M.contrastTextColor({ r: 0.1, g: 0.07, b: 0.08 }), "#ffffff");
  assert.equal(M.contrastTextColor({ r: 0.95, g: 0.95, b: 0.95 }), "#000000");
  assert.equal(M.contrastTextColor({ r: 25, g: 17, b: 20 }), "#ffffff");
  assert.equal(M.contrastTextColor({ r: 240, g: 240, b: 240 }), "#000000");
  assert.equal(M.contrastTextColor(null), "#ffffff");
});

test("labels helpers add and remove skipped account labels once", () => {
  assert.deepEqual(M.addLabel(["A"], "B"), ["A", "B"]);
  assert.deepEqual(M.addLabel(["A"], "A"), ["A"]);
  assert.deepEqual(M.removeLabel(["A", "B", "A"], "A"), ["B"]);
  assert.equal(M.countHotp(listOK().entries), 1);
});

// ---------------------------------------------------------------------------
// Setup Diagnostics
// ---------------------------------------------------------------------------

const SETTINGS = { cliPath: "ente", accountName: "", sortMode: "recent", closeOnCopy: true, toastOnCopy: true, clipboardClearSec: 20 };
const QML_OK = { loaded: true, registered: true };
const CHECK_IDS = [
  "cli_found", "cli_permissions", "cli_version", "cli_commands", "cli_login", "auth_data", "account_list",
  "wl_copy_installed", "wl_copy_executable", "clipboard_available",
  "cli_path_setting", "backend_scripts", "settings_valid", "dependencies",
  "metadata_valid", "capabilities_declared", "plugin_registration"
];

function facts(over = {}) {
  return {
    ok: true,
    cli: { found: true, isFile: true, executable: true, version: "0.4.10", versionOk: true, helpList: true, helpView: true },
    auth: { status: "ok", login: "in" },
    clipboard: { wlCopy: true, wlCopyExec: true, wlPaste: true, wlPasteExec: true, wayland: true, reachable: true },
    deps: { sh: true, timeout: true, od: true, tr: true, head: true },
    plugin: { scriptsOk: true, filesOk: true, missingFiles: "", metadataOk: true, metadataVersion: "1.0.0", idOk: true, capabilitiesOk: true },
    ...over
  };
}

function patch(base, section, values) {
  return { ...base, [section]: { ...base[section], ...values } };
}

function check(res, id) {
  return res.checks.find((c) => c.id === id);
}

test("statusLabel maps all statuses and defaults to Not tested", () => {
  assert.equal(M.statusLabel("passed"), "Passed");
  assert.equal(M.statusLabel("warning"), "Warning");
  assert.equal(M.statusLabel("failed"), "Failed");
  assert.equal(M.statusLabel("not_tested"), "Not tested");
  assert.equal(M.statusLabel("whatever"), "Not tested");
  assert.equal(M.statusLabel(""), "Not tested");
});

test("sanitizeVersion and cleanFileList accept only safe text", () => {
  assert.equal(M.sanitizeVersion(" 0.4.10 "), "0.4.10");
  assert.equal(M.sanitizeVersion("1.0.0-rc1+build"), "1.0.0-rc1+build");
  assert.equal(M.sanitizeVersion("0.4.10; rm -rf /"), "");
  assert.equal(M.sanitizeVersion("<script>"), "");
  assert.equal(M.sanitizeVersion("a".repeat(33)), "");
  assert.equal(M.sanitizeVersion(null), "");
  assert.equal(M.sanitizeVersion(123), "");
  assert.equal(M.cleanFileList("Diagnostics.qml,Service.qml"), "Diagnostics.qml,Service.qml");
  assert.equal(M.cleanFileList("../secret"), "");
  assert.equal(M.cleanFileList("a b"), "");
  assert.equal(M.cleanFileList("a;b"), "");
});

test("parseDiag keeps only whitelisted facts and drops secrets and extras", () => {
  const raw = JSON.stringify({
    ok: true,
    cli: { found: true, isFile: true, executable: true, version: "0.4.10", versionOk: true, helpList: true, helpView: true, raw: "SECRET_CLI_OUTPUT" },
    auth: { status: "ok", login: "in", accounts: [{ id: "11111111-1111-4111-8111-111111111111", email: "fake@example.invalid", otp: "000123" }] },
    clipboard: { wlCopy: true, wlCopyExec: true, wlPaste: true, wlPasteExec: true, wayland: true, reachable: "yes" },
    deps: { sh: true, timeout: true, od: true, tr: true, head: true, extra: true },
    plugin: { scriptsOk: true, filesOk: true, missingFiles: "Diagnostics.qml", metadataOk: true, metadataVersion: "1.0.0", idOk: true, capabilitiesOk: true },
    accounts: [{ email: "fake@example.invalid" }],
    stderr: "SECRET_TOKEN_123"
  });
  const p = M.parseDiag(raw, 0, false, false);
  assert.equal(p.ok, true);
  assert.deepEqual(Object.keys(p).sort(), ["auth", "cli", "clipboard", "deps", "ok", "plugin"]);
  const out = JSON.stringify(p);
  for (const secret of ["SECRET_CLI_OUTPUT", "SECRET_TOKEN_123", "fake@example.invalid", "000123", "11111111-1111-4111-8111-111111111111", "raw", "accounts", "stderr"])
    assert.equal(out.includes(secret), false, "parseDiag leaked: " + secret);
  assert.equal(p.clipboard.reachable, null);
  assert.equal(p.plugin.missingFiles, "Diagnostics.qml");
});

test("parseDiag validates enums, booleans and failure modes", () => {
  const weird = M.parseDiag(JSON.stringify({
    ok: true,
    cli: { version: "0.4.10; rm", found: "yes" },
    auth: { status: "weird", login: "other" },
    clipboard: { reachable: 1 },
    plugin: { missingFiles: "../secret", metadataVersion: "<b>" }
  }), 0, false, false);
  assert.equal(weird.ok, true);
  assert.equal(weird.cli.found, false);
  assert.equal(weird.cli.version, "");
  assert.equal(weird.auth.status, "failed");
  assert.equal(weird.auth.login, "unknown");
  assert.equal(weird.clipboard.reachable, null);
  assert.equal(weird.plugin.missingFiles, "");
  assert.equal(weird.plugin.metadataVersion, "");
  assert.equal(weird.clipboard.wlCopy, false);
  assert.equal(weird.deps.sh, false);

  const errorCase = (raw, code, crashed, timedOut) => {
    const r = M.parseDiag(raw, code, crashed, timedOut);
    assert.equal(r.ok, false);
    return r.error;
  };
  assert.equal(errorCase("", 0, false, true), "DIAG_TIMEOUT");
  assert.equal(errorCase("", 1, true, false), "DIAG_CRASHED");
  assert.equal(errorCase("", 126, false, false), "DIAG_MISSING");
  assert.equal(errorCase("", 127, false, false), "DIAG_MISSING");
  assert.equal(errorCase("", 1, false, false), "DIAG_FAILED");
  assert.equal(errorCase("", 0, false, false), "DIAG_INVALID");
  assert.equal(errorCase("not json", 0, false, false), "DIAG_INVALID");
  assert.equal(errorCase("[]", 0, false, false), "DIAG_INVALID");
  assert.equal(errorCase(JSON.stringify({ ok: false }), 0, false, false), "DIAG_INVALID");
  assert.equal(errorCase(JSON.stringify({ ok: true, pad: "x".repeat(70000) }), 0, false, false), "DIAG_INVALID");
});

test("healthy facts produce 17 passed checks and a clean report", () => {
  const res = M.buildDiagnostics(facts(), SETTINGS, QML_OK);
  assert.deepEqual(res.checks.map((c) => c.id), CHECK_IDS);
  assert.equal(new Set(res.checks.map((c) => c.id)).size, 17);
  assert.equal(res.checks.every((c) => c.status === "passed"), true);
  assert.equal(res.checks.every((c) => c.name.length > 0 && c.explanation.length > 0), true);
  assert.equal(res.checks.every((c) => c.fix === ""), true);
  assert.deepEqual(res.summary, { passed: 17, warning: 0, failed: 0, notTested: 0, total: 17, overall: "passed", overallText: "Setup is ready" });
  assert.equal(res.pluginVersion, "1.0.0");
  assert.equal(res.cliVersion, "0.4.10");
  assert.match(res.report, /^Ente Authenticator setup diagnostics\n/);
  assert.match(res.report, /Plugin version: 1\.0\.0/);
  assert.match(res.report, /Ente CLI version: 0\.4\.10/);
  assert.match(res.report, /Overall status: Setup is ready/);
  assert.match(res.report, /Summary: 17 passed, 0 warning\(s\), 0 failed, 0 not tested/);
  assert.match(res.report, /\[Passed\] Ente CLI found/);
  assert.match(res.report, /\[Passed\] Plugin registration/);
  assert.match(res.report, /No codes, account names, tokens or secrets are included in this report\./);
  for (const id of CHECK_IDS)
    assert.equal(res.report.includes("[" + "Passed" + "] " + check(res, id).name), true);
});

test("buildDiagnostics never copies extra or secret fields into the report", () => {
  const secretFacts = facts({
    stderr: "SECRET_STDERR",
    accounts: [{ id: "11111111-1111-4111-8111-111111111111", email: "fake@example.invalid", otp: "000123" }],
    cli: { ...facts().cli, raw: "SECRET_RAW", version: "0.4.10" },
    plugin: { ...facts().plugin, missingFiles: "../secret,SECRET.qml" }
  });
  const res = M.buildDiagnostics(secretFacts, { ...SETTINGS, cliPath: "ente", accountName: "SECRET_ACCOUNT" }, QML_OK);
  for (const secret of ["SECRET_STDERR", "SECRET_RAW", "fake@example.invalid", "000123", "11111111-1111-4111-8111-111111111111", "../secret", "SECRET.qml", "SECRET_ACCOUNT"])
    assert.equal(res.report.includes(secret), false, "report leaked: " + secret);
});

test("missing CLI fails its checks and marks dependent checks Not tested", () => {
  const f = patch(facts(), "cli", { found: false, isFile: false, executable: false, version: "", versionOk: false, helpList: false, helpView: false });
  f.auth = { status: "missing", login: "unknown" };
  const res = M.buildDiagnostics(f, SETTINGS, QML_OK);
  assert.equal(check(res, "cli_found").status, "failed");
  assert.equal(check(res, "cli_path_setting").status, "failed");
  for (const id of ["cli_permissions", "cli_version", "cli_commands", "cli_login", "auth_data", "account_list"])
    assert.equal(check(res, id).status, "not_tested", id);
  assert.equal(check(res, "wl_copy_installed").status, "passed");
  assert.equal(check(res, "backend_scripts").status, "passed");
  assert.equal(check(res, "plugin_registration").status, "passed");
  assert.match(check(res, "cli_found").fix, /Ente CLI 0\.4\.10/);
  assert.equal(res.summary.failed, 2);
  assert.equal(res.summary.warning, 0);
  assert.equal(res.summary.overall, "failed");
  assert.equal(res.summary.overallText, "Setup has problems");
  for (const c of res.checks)
    if (c.status === "failed") assert.equal(c.fix.length > 0, true, "failed check needs a fix: " + c.id);
  assert.match(res.report, /Install Ente CLI 0\.4\.10 or newer/);
});

test("CLI permissions detect a non-executable or non-file CLI", () => {
  const noExec = patch(patch(facts(), "cli", { executable: false, version: "", versionOk: false, helpList: false, helpView: false }), "auth", { status: "missing", login: "unknown" });
  const r1 = M.buildDiagnostics(noExec, SETTINGS, QML_OK);
  assert.equal(check(r1, "cli_found").status, "passed");
  assert.equal(check(r1, "cli_permissions").status, "failed");
  assert.match(check(r1, "cli_permissions").fix, /chmod \+x/);
  assert.equal(check(r1, "cli_version").status, "not_tested");
  assert.equal(check(r1, "cli_commands").status, "not_tested");
  assert.equal(check(r1, "cli_login").status, "not_tested");
  assert.equal(check(r1, "auth_data").status, "not_tested");
  assert.equal(check(r1, "account_list").status, "not_tested");
  assert.equal(check(r1, "cli_path_setting").status, "passed");
  assert.equal(r1.summary.failed, 1);
  assert.equal(r1.summary.warning, 0);

  const dir = patch(noExec, "cli", { isFile: false });
  const r2 = M.buildDiagnostics(dir, SETTINGS, QML_OK);
  assert.equal(check(r2, "cli_permissions").status, "failed");
  assert.match(check(r2, "cli_permissions").explanation, /not a regular file/);
});

test("old CLI and unreadable CLI version fail the version and command checks", () => {
  const old = patch(patch(facts(), "cli", { version: "0.3.9", versionOk: false, helpList: false, helpView: false }), "auth", { status: "unsupported", login: "out" });
  const res = M.buildDiagnostics(old, SETTINGS, QML_OK);
  assert.equal(check(res, "cli_version").status, "failed");
  assert.match(check(res, "cli_version").explanation, /0\.3\.9 is older than 0\.4\.10/);
  assert.equal(check(res, "cli_commands").status, "failed");
  assert.match(check(res, "cli_commands").fix, /old Go CLI/);
  assert.equal(check(res, "cli_login").status, "failed");
  assert.equal(check(res, "auth_data").status, "not_tested");
  assert.equal(check(res, "account_list").status, "not_tested");
  assert.equal(res.summary.failed, 3);
  assert.equal(res.summary.warning, 0);

  const unreadable = patch(facts(), "cli", { version: "", versionOk: false });
  const r2 = M.buildDiagnostics(unreadable, SETTINGS, QML_OK);
  assert.equal(check(r2, "cli_version").status, "failed");
  assert.match(check(r2, "cli_version").explanation, /could not be read/);
  assert.equal(check(r2, "cli_commands").status, "passed");
});

test("login failures, local data failures and empty lists are separate checks", () => {
  const auth = (status, login) => patch(facts(), "auth", { status, login });

  const notLoggedIn = M.buildDiagnostics(auth("not_authenticated", "out"), SETTINGS, QML_OK);
  assert.equal(check(notLoggedIn, "cli_login").status, "failed");
  assert.equal(check(notLoggedIn, "auth_data").status, "not_tested");
  assert.equal(check(notLoggedIn, "account_list").status, "not_tested");
  assert.match(check(notLoggedIn, "cli_login").fix, /ente account login --app auth/);
  assert.equal(notLoggedIn.summary.failed, 1);
  assert.equal(notLoggedIn.summary.warning, 0);

  const appLoggedOut = M.buildDiagnostics(auth("not_authenticated", "in"), SETTINGS, QML_OK);
  assert.equal(check(appLoggedOut, "cli_login").status, "warning");
  assert.match(check(appLoggedOut, "cli_login").explanation, /Ente Auth app is not logged in/);
  assert.equal(check(appLoggedOut, "auth_data").status, "not_tested");
  assert.equal(check(appLoggedOut, "account_list").status, "not_tested");
  assert.equal(appLoggedOut.summary.failed, 0);
  assert.equal(appLoggedOut.summary.warning, 1);
  assert.equal(appLoggedOut.summary.overallText, "Setup works with warnings");

  const unknown = M.buildDiagnostics(auth("failed", "unknown"), SETTINGS, QML_OK);
  assert.equal(check(unknown, "cli_login").status, "warning");
  assert.equal(check(unknown, "auth_data").status, "failed");
  assert.equal(check(unknown, "account_list").status, "failed");

  const empty = M.buildDiagnostics(auth("empty", "in"), SETTINGS, QML_OK);
  assert.equal(check(empty, "cli_login").status, "passed");
  assert.equal(check(empty, "auth_data").status, "warning");
  assert.equal(check(empty, "account_list").status, "warning");
  assert.match(check(empty, "auth_data").explanation, /no codes to show/);
  assert.match(check(empty, "account_list").explanation, /account list is empty/);
  assert.equal(check(empty, "auth_data").explanation.includes("not logged in"), false);
  assert.equal(empty.summary.failed, 0);
  assert.equal(empty.summary.warning, 2);
  assert.equal(empty.summary.passed, 15);
  assert.equal(empty.summary.overallText, "Setup works with warnings");
  assert.equal(empty.report.includes("No logged-in Ente account"), false);

  const noLocal = M.buildDiagnostics(auth("no_local_data", "in"), SETTINGS, QML_OK);
  assert.equal(check(noLocal, "cli_login").status, "passed");
  assert.equal(check(noLocal, "auth_data").status, "failed");
  assert.match(check(noLocal, "auth_data").fix, /ente auth code list once without --offline/);
  assert.equal(check(noLocal, "account_list").status, "not_tested");
  assert.equal(noLocal.summary.failed, 1);
  assert.equal(noLocal.summary.warning, 0);

  const failed = M.buildDiagnostics(auth("failed", "in"), SETTINGS, QML_OK);
  assert.equal(check(failed, "auth_data").status, "failed");
  assert.equal(check(failed, "account_list").status, "failed");
  assert.equal(check(failed, "cli_login").status, "passed");

  const invalid = M.buildDiagnostics(auth("invalid_json", "in"), SETTINGS, QML_OK);
  assert.equal(check(invalid, "auth_data").status, "failed");
  assert.equal(check(invalid, "account_list").status, "failed");

  const unsupported = M.buildDiagnostics(auth("unsupported", "in"), SETTINGS, QML_OK);
  assert.equal(check(unsupported, "auth_data").status, "not_tested");
  assert.equal(check(unsupported, "account_list").status, "not_tested");
});

test("clipboard checks cover missing, non-executable, no Wayland and unconfirmed states", () => {
  const clip = (values) => patch(facts(), "clipboard", values);

  const missing = M.buildDiagnostics(clip({ wlCopy: false, wlCopyExec: false, wlPaste: false, wlPasteExec: false, wayland: false, reachable: null }), SETTINGS, QML_OK);
  assert.equal(check(missing, "wl_copy_installed").status, "failed");
  assert.match(check(missing, "wl_copy_installed").fix, /wl-clipboard package/);
  assert.equal(check(missing, "wl_copy_executable").status, "not_tested");
  assert.equal(check(missing, "clipboard_available").status, "warning");
  assert.equal(missing.summary.failed, 1);
  assert.equal(missing.summary.warning, 1);

  const noExec = M.buildDiagnostics(clip({ wlCopyExec: false }), SETTINGS, QML_OK);
  assert.equal(check(noExec, "wl_copy_installed").status, "passed");
  assert.equal(check(noExec, "wl_copy_executable").status, "failed");
  assert.equal(check(noExec, "clipboard_available").status, "warning");

  const noWayland = M.buildDiagnostics(clip({ wayland: false, reachable: null }), SETTINGS, QML_OK);
  assert.equal(check(noWayland, "wl_copy_installed").status, "passed");
  assert.equal(check(noWayland, "wl_copy_executable").status, "passed");
  assert.equal(check(noWayland, "clipboard_available").status, "warning");
  assert.match(check(noWayland, "clipboard_available").fix, /Wayland/);
  assert.equal(noWayland.summary.failed, 0);
  assert.equal(noWayland.summary.warning, 1);

  const noPaste = M.buildDiagnostics(clip({ wlPaste: false, wlPasteExec: false }), SETTINGS, QML_OK);
  assert.equal(check(noPaste, "clipboard_available").status, "warning");
  assert.match(check(noPaste, "clipboard_available").explanation, /Clipboard tools are not ready/);

  const unconfirmed = M.buildDiagnostics(clip({ reachable: null }), SETTINGS, QML_OK);
  assert.equal(check(unconfirmed, "clipboard_available").status, "warning");
  assert.match(check(unconfirmed, "clipboard_available").explanation, /could not be confirmed/);

  const falseReach = M.buildDiagnostics(clip({ reachable: false }), SETTINGS, QML_OK);
  assert.equal(check(falseReach, "clipboard_available").status, "warning");

  assert.equal(check(M.buildDiagnostics(clip({ reachable: true }), SETTINGS, QML_OK), "clipboard_available").status, "passed");
});

test("diagSettingIssues finds bad settings and accepts defaults", () => {
  assert.deepEqual(M.diagSettingIssues(SETTINGS), []);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, cliPath: "~/bin/ente" }), []);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, cliPath: "" }), []);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, cliPath: "--offline" }), ["cliPath"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, cliPath: "a\nb" }), ["cliPath"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, cliPath: 123 }), ["cliPath"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, cliPath: "a".repeat(600) }), ["cliPath"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, accountName: "-x" }), ["accountName"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, accountName: "a\nb" }), ["accountName"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, sortMode: "weird" }), ["sortMode"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, clipboardClearSec: 601 }), ["clipboardClearSec"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, clipboardClearSec: -1 }), ["clipboardClearSec"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, clipboardClearSec: 1.5 }), ["clipboardClearSec"]);
  assert.deepEqual(M.diagSettingIssues({ ...SETTINGS, clipboardClearSec: "nope" }), ["clipboardClearSec"]);
  assert.deepEqual(M.diagSettingIssues(null), ["settings"]);
  assert.deepEqual(M.diagSettingIssues([]), ["settings"]);
});

test("plugin settings and CLI path checks report invalid settings", () => {
  const noSettings = M.buildDiagnostics(facts(), null, QML_OK);
  assert.equal(check(noSettings, "cli_path_setting").status, "failed");
  assert.equal(check(noSettings, "settings_valid").status, "failed");
  assert.equal(check(noSettings, "backend_scripts").status, "passed");
  assert.equal(noSettings.summary.failed, 2);

  const badPath = M.buildDiagnostics(facts(), { ...SETTINGS, cliPath: "--offline" }, QML_OK);
  assert.equal(check(badPath, "cli_path_setting").status, "failed");
  assert.equal(check(badPath, "settings_valid").status, "warning");
  assert.equal(check(badPath, "cli_found").status, "passed");

  const badSort = M.buildDiagnostics(facts(), { ...SETTINGS, sortMode: "weird" }, QML_OK);
  assert.equal(check(badSort, "cli_path_setting").status, "passed");
  assert.equal(check(badSort, "settings_valid").status, "warning");
  assert.equal(badSort.summary.failed, 0);
  assert.equal(badSort.summary.warning, 1);
});

test("backend script, metadata, capability and registration checks", () => {
  const noScripts = M.buildDiagnostics(patch(facts(), "plugin", { scriptsOk: false }), SETTINGS, QML_OK);
  assert.equal(check(noScripts, "backend_scripts").status, "failed");
  assert.match(check(noScripts, "backend_scripts").fix, /chmod \+x/);

  const missingFile = M.buildDiagnostics(patch(facts(), "plugin", { filesOk: false, missingFiles: "Diagnostics.qml,Service.qml" }), SETTINGS, QML_OK);
  assert.equal(check(missingFile, "plugin_registration").status, "failed");
  assert.match(check(missingFile, "plugin_registration").explanation, /Missing: Diagnostics\.qml, Service\.qml\./);
  assert.match(check(missingFile, "plugin_registration").fix, /Install from URL/);

  const badMissing = M.buildDiagnostics(patch(facts(), "plugin", { filesOk: false, missingFiles: "../secret" }), SETTINGS, QML_OK);
  assert.equal(check(badMissing, "plugin_registration").status, "failed");
  assert.equal(check(badMissing, "plugin_registration").explanation.includes("../secret"), false);
  assert.equal(badMissing.report.includes("../secret"), false);

  const badMeta = M.buildDiagnostics(patch(facts(), "plugin", { metadataOk: false, capabilitiesOk: false, metadataVersion: "<b>" }), SETTINGS, QML_OK);
  assert.equal(check(badMeta, "metadata_valid").status, "failed");
  assert.equal(check(badMeta, "capabilities_declared").status, "failed");
  assert.match(check(badMeta, "metadata_valid").fix, /metadata\.json is at the repository root/);
  assert.match(check(badMeta, "capabilities_declared").fix, /allow its capabilities in Nexus/);
  assert.match(badMeta.report, /Plugin version: unknown/);
  assert.equal(badMeta.report.includes("<b>"), false);

  const loaded = M.buildDiagnostics(facts(), SETTINGS, { loaded: true, registered: false });
  assert.equal(check(loaded, "plugin_registration").status, "warning");
  const notLoaded = M.buildDiagnostics(facts(), SETTINGS, { loaded: false, registered: false });
  assert.equal(check(notLoaded, "plugin_registration").status, "failed");
  assert.equal(check(notLoaded, "plugin_registration").fix.length > 0, true);
  const noQml = M.buildDiagnostics(facts(), SETTINGS, null);
  assert.equal(check(noQml, "plugin_registration").status, "failed");
});

test("diagnostics helper failure modes produce a failed backend check and safe report", () => {
  const expected = {
    DIAG_TIMEOUT: "Diagnostics timed out.",
    DIAG_MISSING: "The diagnostics helper is missing or not executable.",
    DIAG_CRASHED: "The diagnostics helper stopped unexpectedly.",
    DIAG_INVALID: "The diagnostics helper returned unreadable data.",
    DIAG_FAILED: "The diagnostics helper exited with an error."
  };
  for (const [code, text] of Object.entries(expected)) {
    const res = M.buildDiagnostics({ ok: false, error: code }, SETTINGS, QML_OK);
    assert.equal(check(res, "backend_scripts").status, "failed");
    assert.equal(check(res, "backend_scripts").explanation, text);
    assert.equal(check(res, "backend_scripts").fix.length > 0, true);
    for (const id of ["cli_found", "cli_permissions", "cli_version", "cli_commands", "cli_login", "auth_data", "account_list", "wl_copy_installed", "wl_copy_executable", "clipboard_available", "cli_path_setting", "dependencies", "metadata_valid", "capabilities_declared"])
      assert.equal(check(res, id).status, "not_tested", code + " " + id);
    assert.equal(check(res, "settings_valid").status, "passed");
    assert.equal(check(res, "plugin_registration").status, "warning");
    assert.equal(res.summary.failed, 1);
    assert.equal(res.summary.warning, 1);
    assert.equal(res.report.includes("SECRET"), false);
  }
  const rawFail = M.buildDiagnosticsFromRaw("", 127, false, false, SETTINGS, QML_OK);
  assert.equal(check(rawFail, "backend_scripts").explanation, expected.DIAG_MISSING);
  const crashed = M.buildDiagnosticsFromRaw("", 1, true, false, SETTINGS, QML_OK);
  assert.equal(check(crashed, "backend_scripts").explanation, expected.DIAG_CRASHED);
  const parsed = M.buildDiagnosticsFromRaw(JSON.stringify(facts()), 0, false, false, SETTINGS, QML_OK);
  assert.equal(parsed.summary.passed, 17);
});

test("missing tools and mixed summaries set the overall status", () => {
  const noOd = M.buildDiagnostics(patch(facts(), "deps", { od: false, timeout: false }), SETTINGS, QML_OK);
  assert.equal(check(noOd, "dependencies").status, "failed");
  assert.match(check(noOd, "dependencies").explanation, /Missing required tools: timeout, od\./);
  assert.equal(noOd.summary.failed, 1);
  assert.equal(noOd.summary.overall, "failed");

  const mixed = M.summarizeChecks([{ status: "passed" }, { status: "warning" }, { status: "failed" }, { status: "not_tested" }, { status: "bogus" }]);
  assert.equal(mixed.passed, 1);
  assert.equal(mixed.warning, 1);
  assert.equal(mixed.failed, 1);
  assert.equal(mixed.notTested, 2);
  assert.equal(mixed.total, 5);
  assert.equal(mixed.overall, "failed");
  assert.equal(M.summarizeChecks([{ status: "passed" }, { status: "warning" }]).overall, "warning");
  assert.equal(M.summarizeChecks([{ status: "passed" }]).overall, "passed");
  assert.equal(M.summarizeChecks([]).overall, "not_tested");
  assert.equal(M.summarizeChecks([]).overallText, "Not tested");
  assert.equal(M.summarizeChecks(null).total, 0);
});
