.pragma library

// Pure helpers for the Ente Authenticator plugin. Nothing here runs processes or
// touches the filesystem; Service.qml and the tests call these functions.

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v)
}

function cleanText(v, max) {
  if (typeof v !== "string")
    return ""
  var s = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim()
  return s.slice(0, max || 256)
}

function cleanAccountName(v) {
  var s = cleanText(v, 128)
  if (s.charAt(0) === "-")
    return ""
  return s
}

function defaultPeriod(type) {
  return 30
}

function failure(code, message) {
  return { ok: false, entries: [], error: { code: code, message: String(message || "") }, warning: "", skipped: [] }
}

function normalizeList(parsed) {
  var p = parsed || {}
  return {
    ok: p.ok === true,
    entries: Array.isArray(p.entries) ? p.entries : [],
    error: p.error || null,
    warning: p.warning ? String(p.warning) : "",
    skipped: Array.isArray(p.skipped) ? p.skipped : []
  }
}

function normalizeEntry(raw, index) {
  if (!isPlainObject(raw))
    return null
  var id = cleanText(raw.id, 128)
  if (!id)
    return null
  var type = cleanText(raw.type, 16).toLowerCase()
  if (type !== "totp" && type !== "steam" && type !== "hotp")
    type = "totp"
  return {
    id: id,
    name: cleanText(raw.name, 256),
    issuer: cleanText(raw.issuer, 256),
    account: cleanText(raw.accountName, 256),
    type: type,
    state: type === "hotp" ? "hotp" : "loading",
    code: "",
    validUntil: 0,
    period: defaultPeriod(type),
    retryAt: 0,
    lastError: "",
    order: index
  }
}

function classifyError(stderr, exitCode) {
  if (exitCode === 126 || exitCode === 127)
    return { code: "CLI_MISSING", message: "" }
  var s = String(stderr || "").toLowerCase()
  if (s.indexOf("unknown command") >= 0 || s.indexOf("unexpected argument") >= 0 || s.indexOf("unknown flag") >= 0
      || s.indexOf("unrecognized") >= 0 || s.indexOf("unknown option") >= 0)
    return { code: "CLI_UNSUPPORTED", message: "" }
  if (s.indexOf("no accounts") >= 0 || s.indexOf("not logged in") >= 0 || s.indexOf("unknown account") >= 0
      || s.indexOf("no account named") >= 0 || s.indexOf("select an account") >= 0 || s.indexOf("several accounts") >= 0
      || s.indexOf("unauthorized") >= 0 || s.indexOf("http 401") >= 0)
    return { code: "NOT_AUTHENTICATED", message: "" }
  if (s.indexOf("no auth") >= 0 || s.indexOf("not synced") >= 0 || s.indexOf("no local") >= 0
      || s.indexOf("offline") >= 0)
    return { code: "NO_LOCAL_DATA", message: "" }
  if (s.indexOf("dial tcp") >= 0 || s.indexOf("no such host") >= 0 || s.indexOf("network is unreachable") >= 0
      || s.indexOf("connection refused") >= 0 || s.indexOf("connection reset") >= 0 || s.indexOf("i/o timeout") >= 0
      || s.indexOf("context deadline exceeded") >= 0 || s.indexOf("temporary failure in name resolution") >= 0
      || s.indexOf("failed to connect") >= 0 || s.indexOf("tls handshake") >= 0 || s.indexOf("client.timeout") >= 0)
    return { code: "NETWORK", message: "" }
  return { code: "CLI_FAILED", message: "" }
}

// `ente auth code list --json --offline --no-input --all` prints a JSON array.
function parseEnteList(raw, exitCode, crashed, timedOut, stderr) {
  if (timedOut)
    return normalizeList(failure("CLI_TIMEOUT", ""))
  if (crashed)
    return normalizeList(failure("CLI_CRASHED", ""))
  if (exitCode === 126 || exitCode === 127)
    return normalizeList(failure("CLI_MISSING", ""))
  if (exitCode !== 0) {
    var err = classifyError(stderr, exitCode)
    return normalizeList(failure(err.code, err.message))
  }
  var text = String(raw || "").trim()
  if (!text.length)
    return normalizeList(failure("CLI_FAILED", ""))
  var data
  try {
    data = JSON.parse(text)
  } catch (e) {
    return normalizeList(failure("INVALID_JSON", ""))
  }
  if (!Array.isArray(data))
    return normalizeList(failure("INVALID_RESPONSE", ""))
  var entries = []
  var seen = {}
  for (var i = 0; i < data.length && entries.length < 1000; i++) {
    var entry = normalizeEntry(data[i], i)
    if (!entry || seen[entry.id])
      continue
    seen[entry.id] = true
    entries.push(entry)
  }
  if (data.length > 0 && entries.length === 0)
    return normalizeList(failure("INVALID_RESPONSE", ""))
  return normalizeList({ ok: true, entries: entries, error: null, warning: "", skipped: [] })
}

function parseValidUntil(v) {
  if (typeof v !== "string")
    return NaN
  var s = v.trim()
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s))
    return NaN
  var ms = Date.parse(s)
  if (!isFinite(ms))
    return NaN
  return Math.floor(ms / 1000)
}

function isOtp(type, s) {
  if (typeof s !== "string")
    return false
  if (type === "steam")
    return /^[A-Z0-9]{5}$/.test(s)
  return /^[0-9]{1,10}$/.test(s)
}

// A code is safe to copy only when it is all digits or a 5-character Steam code.
function isCode(s) {
  if (s === null || s === undefined)
    return false
  s = String(s)
  return /^[0-9]{1,10}$/.test(s) || /^[A-Z0-9]{5}$/.test(s)
}

// `ente auth code view ACCOUNT_ID --json --offline --no-input` prints one object.
function parseEnteView(raw, exitCode, crashed, timedOut, stderr, expectedId, nowSec) {
  if (timedOut)
    return { ok: false, error: { code: "VIEW_TIMEOUT", message: "" } }
  if (crashed)
    return { ok: false, error: { code: "CLI_CRASHED", message: "" } }
  if (exitCode === 126 || exitCode === 127)
    return { ok: false, error: { code: "CLI_MISSING", message: "" } }
  if (exitCode !== 0)
    return { ok: false, error: classifyError(stderr, exitCode) }
  var text = String(raw || "").trim()
  if (!text.length)
    return { ok: false, error: { code: "CLI_FAILED", message: "" } }
  var data
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: { code: "INVALID_JSON", message: "" } }
  }
  if (!isPlainObject(data))
    return { ok: false, error: { code: "INVALID_RESPONSE", message: "" } }
  var id = cleanText(data.id, 128)
  if (!id || id !== String(expectedId || ""))
    return { ok: false, error: { code: "ID_MISMATCH", message: "" } }
  var type = cleanText(data.type, 16).toLowerCase()
  if (type === "hotp")
    return { ok: false, error: { code: "HOTP_UNSUPPORTED", message: "" } }
  if (type !== "steam")
    type = "totp"
  if (typeof data.otp !== "string")
    return { ok: false, error: { code: "INVALID_OTP", message: "" } }
  var otp = data.otp.trim()
  if (!isOtp(type, otp))
    return { ok: false, error: { code: "INVALID_OTP", message: "" } }
  var validUntil = parseValidUntil(data.validUntil)
  if (!isFinite(validUntil) || validUntil <= 0)
    return { ok: false, error: { code: "INVALID_EXPIRY", message: "" } }
  return { ok: true, id: id, type: type, otp: otp, validUntil: validUntil, expired: validUntil <= Number(nowSec || 0) }
}

function initialJobs(entries) {
  var jobs = []
  var list = entries || []
  for (var i = 0; i < list.length; i++) {
    var e = list[i]
    if (!e || (e.type !== "totp" && e.type !== "steam"))
      continue
    if (e.state === "loading" || e.state === "expired" || e.state === "error")
      jobs.push({ id: e.id, reason: "initial" })
  }
  return jobs
}

// Marks codes whose expiry passed as expired and clears the OTP string at once.
// Returns the jobs that are due: expired codes, plus failed entries past backoff.
function dueJobs(entries, nowSec) {
  var t = Number(nowSec) || 0
  var list = entries || []
  var out = list.slice()
  var jobs = []
  var changed = false
  for (var i = 0; i < list.length; i++) {
    var e = list[i]
    if (!isPlainObject(e))
      continue
    if (e.state === "ok") {
      var vu = Number(e.validUntil) || 0
      if (vu > 0 && vu <= t) {
        out[i] = Object.assign({}, e, { state: "expired", code: "", retryAt: t })
        jobs.push({ id: e.id, reason: "expiry" })
        changed = true
      }
    } else if (e.state === "expired") {
      if (t >= (Number(e.retryAt) || 0))
        jobs.push({ id: e.id, reason: "expiry" })
    } else if (e.state === "error") {
      if (t >= (Number(e.retryAt) || 0))
        jobs.push({ id: e.id, reason: "retry" })
    }
  }
  return { entries: changed ? out : list, jobs: jobs, changed: changed }
}

function applyView(entries, id, view, nowSec, learnPeriod) {
  if (!view || view.ok !== true)
    return entries
  var list = entries || []
  var out = list.slice()
  var t = Number(nowSec) || 0
  for (var i = 0; i < out.length; i++) {
    var e = out[i]
    if (!e || e.id !== id)
      continue
    var period = Number(e.period) || defaultPeriod(e.type)
    if (learnPeriod) {
      var old = Number(e.validUntil) || 0
      var diff = Number(view.validUntil) - old
      if (old > 0 && diff >= 5 && diff <= 300)
        period = diff
    }
    var expired = !(Number(view.validUntil) > t)
    out[i] = Object.assign({}, e, {
      type: view.type || e.type || "totp",
      code: expired ? "" : String(view.otp),
      validUntil: Number(view.validUntil) || 0,
      period: period,
      state: expired ? "expired" : "ok",
      retryAt: expired ? t + 2 : 0,
      lastError: ""
    })
    return out
  }
  return list
}

function applyViewError(entries, id, error, nowSec, failCount) {
  var list = entries || []
  var out = list.slice()
  var t = Number(nowSec) || 0
  var fails = Math.max(1, Number(failCount) || 1)
  var wait = Math.min(60, 5 * Math.pow(2, fails - 1))
  for (var i = 0; i < out.length; i++) {
    var e = out[i]
    if (!e || e.id !== id)
      continue
    out[i] = Object.assign({}, e, {
      state: "error",
      code: "",
      retryAt: t + wait,
      lastError: String((error && error.code) || "CLI_FAILED")
    })
    return out
  }
  return list
}

function isFatalError(error) {
  var code = String((error && error.code) || "")
  return code === "CLI_MISSING" || code === "NOT_AUTHENTICATED" || code === "NO_LOCAL_DATA"
    || code === "CLI_UNSUPPORTED" || code === "PLUGIN_PATH"
}

function entryKey(entry) {
  if (!entry)
    return ""
  if (entry.id)
    return "id:" + String(entry.id)
  return "label:" + String(entry.issuer || "") + "|" + String(entry.account || "") + "|" + String(entry.name || "")
}

function entryTitle(entry) {
  if (!entry)
    return "Account"
  return String(entry.issuer || entry.name || entry.account || "Account")
}

function entrySubtitle(entry) {
  if (!entry)
    return ""
  var title = entryTitle(entry)
  var account = String(entry.account || "")
  if (account && account !== title) {
    // When the issuer is empty the title is the full name, which often
    // already contains the account; do not repeat it on the second line.
    if (!entry.issuer && entry.name && String(entry.name).indexOf(account) >= 0)
      return ""
    return account
  }
  if (!account && entry.name && String(entry.name) !== title)
    return String(entry.name)
  return ""
}

function entryLabel(entry) {
  var title = entryTitle(entry)
  var sub = entrySubtitle(entry)
  return sub ? title + " (" + sub + ")" : title
}

function countHotp(entries) {
  var n = 0
  var list = entries || []
  for (var i = 0; i < list.length; i++)
    if (list[i] && list[i].type === "hotp")
      n++
  return n
}

function codeState(entry, nowSec) {
  if (!entry) {
    return { code: "", remaining: 0, period: 30, stale: true, hotp: false, loading: true, error: false }
  }
  var period = Number(entry.period) || defaultPeriod(entry.type)
  var state = String(entry.state || "loading")
  if (state === "hotp")
    return { code: "", remaining: 0, period: period, stale: false, hotp: true, loading: false, error: false }
  if (state === "ok") {
    var remaining = Math.max(0, Math.ceil((Number(entry.validUntil) || 0) - (Number(nowSec) || 0)))
    if (remaining <= 0 || !entry.code)
      return { code: "", remaining: 0, period: period, stale: true, hotp: false, loading: false, error: false }
    return { code: String(entry.code), remaining: remaining, period: period, stale: false, hotp: false, loading: false, error: false }
  }
  if (state === "error")
    return { code: "", remaining: 0, period: period, stale: true, hotp: false, loading: false, error: true }
  return { code: "", remaining: 0, period: period, stale: true, hotp: false, loading: true, error: false }
}

function formatCode(code) {
  var s = String(code || "").replace(/\s+/g, "")
  if (s.length === 6)
    return s.slice(0, 3) + " " + s.slice(3)
  if (s.length === 8)
    return s.slice(0, 4) + " " + s.slice(4)
  return s
}

function addLabel(list, label) {
  var out = Array.isArray(list) ? list.slice() : []
  if (label && out.indexOf(label) < 0)
    out.push(String(label))
  return out
}

function removeLabel(list, label) {
  var out = []
  var src = Array.isArray(list) ? list : []
  for (var i = 0; i < src.length; i++)
    if (src[i] !== label)
      out.push(src[i])
  return out
}

function matchScore(entry, q) {
  q = String(q || "").trim().toLowerCase()
  if (!q)
    return 0
  var issuer = String(entry.issuer || "").toLowerCase()
  var name = String(entry.name || "").toLowerCase()
  var account = String(entry.account || "").toLowerCase()
  var title = issuer || name
  if (title.indexOf(q) === 0)
    return 0
  if ((" " + title).indexOf(" " + q) >= 0)
    return 1
  if (title.indexOf(q) >= 0)
    return 2
  if (account.indexOf(q) >= 0 || name.indexOf(q) >= 0 || issuer.indexOf(q) >= 0)
    return 3
  var hay = title + " " + issuer + " " + account + " " + name
  var j = 0
  for (var i = 0; i < hay.length && j < q.length; i++)
    if (hay[i] === q[j])
      j++
  return j === q.length ? 4 : -1
}

function rankEntries(entries, query, pins, used, sortMode) {
  var q = String(query || "").trim().toLowerCase()
  var rows = []
  var list = entries || []
  for (var i = 0; i < list.length; i++) {
    var e = list[i]
    var score = matchScore(e, q)
    if (score < 0)
      continue
    var key = entryKey(e)
    rows.push({
      e: e,
      score: score,
      pinned: !!(pins && pins[key]),
      used: Number(used && used[key]) || 0,
      vault: i
    })
  }
  rows.sort(function(a, b) {
    if (a.score !== b.score)
      return a.score - b.score
    if (a.pinned !== b.pinned)
      return a.pinned ? -1 : 1
    if (sortMode === "recent" && a.used !== b.used)
      return b.used - a.used
    if (sortMode === "vault")
      return a.vault - b.vault
    var at = entryTitle(a.e).toLowerCase(), bt = entryTitle(b.e).toLowerCase()
    if (at !== bt)
      return at < bt ? -1 : 1
    var aa = String(a.e.account || "").toLowerCase(), ba = String(b.e.account || "").toLowerCase()
    if (aa !== ba)
      return aa < ba ? -1 : 1
    return a.vault - b.vault
  })
  var out = []
  for (var k = 0; k < rows.length; k++)
    out.push({ entry: rows[k].e, pinned: rows[k].pinned })
  return out
}

function parseMap(raw) {
  try {
    var d = JSON.parse(String(raw || "{}"))
    if (!isPlainObject(d))
      return {}
    return d
  } catch (e) {
    return {}
  }
}

function cleanPins(data) {
  var out = {}
  if (!isPlainObject(data))
    return out
  var keys = Object.keys(data)
  for (var i = 0; i < keys.length && i < 400; i++) {
    var k = keys[i]
    if (k.length > 0 && k.length <= 300 && data[k] === true)
      out[k] = true
  }
  return out
}

function cleanUsed(data) {
  var out = {}
  if (!isPlainObject(data))
    return out
  var keys = Object.keys(data)
  for (var i = 0; i < keys.length && i < 400; i++) {
    var k = keys[i]
    var v = data[k]
    if (k.length > 0 && k.length <= 300 && typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v)
      out[k] = v
  }
  return out
}

function limitPins(map, max) {
  var out = {}
  var keys = Object.keys(map || {})
  var keep = Math.max(1, Number(max) || 400)
  for (var i = 0; i < keys.length && i < keep; i++)
    out[keys[i]] = true
  return out
}

function limitUsed(map, max) {
  var entries = []
  var keys = Object.keys(map || {})
  for (var i = 0; i < keys.length; i++) {
    var v = Number(map[keys[i]])
    if (isFinite(v))
      entries.push([keys[i], v])
  }
  entries.sort(function(a, b) { return b[1] - a[1] })
  var out = {}
  var keep = Math.max(1, Number(max) || 400)
  for (var k = 0; k < entries.length && k < keep; k++)
    out[entries[k][0]] = entries[k][1]
  return out
}

function cliListArgs(accountName) {
  var args = ["auth", "code", "list"]
  var acct = cleanAccountName(accountName)
  if (acct.length > 0)
    args.push("--account", acct)
  args.push("--json", "--offline", "--no-input", "--all")
  return args
}

function cliViewArgs(id, accountName) {
  var args = ["auth", "code", "view", String(id || "")]
  var acct = cleanAccountName(accountName)
  if (acct.length > 0)
    args.push("--account", acct)
  args.push("--json", "--offline", "--no-input")
  return args
}

// Explicit online sync list command. It is only used when the user clicks Sync.
function cliSyncArgs(accountName) {
  var args = ["auth", "code", "list"]
  var acct = cleanAccountName(accountName)
  if (acct.length > 0)
    args.push("--account", acct)
  args.push("--json", "--no-input", "--all")
  return args
}

// True only when no sync is running. Repeated clicks cannot start a second sync.
function canStartSync(syncing, running) {
  return !(syncing === true || running === true)
}

// Picks pure white or pure black text for a background color. Accepts a QML
// color object (r, g, b in 0..1) or a #rrggbb string.
function contrastTextColor(bg) {
  var r = 0
  var g = 0
  var b = 0
  if (typeof bg === "string") {
    var hex = bg.trim().replace(/^#/, "")
    if (/^[0-9a-fA-F]{3}$/.test(hex))
      hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2)
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      r = parseInt(hex.slice(0, 2), 16) / 255
      g = parseInt(hex.slice(2, 4), 16) / 255
      b = parseInt(hex.slice(4, 6), 16) / 255
    }
  } else if (bg && typeof bg === "object") {
    r = Number(bg.r) || 0
    g = Number(bg.g) || 0
    b = Number(bg.b) || 0
    if (r > 1 || g > 1 || b > 1) {
      r /= 255
      g /= 255
      b /= 255
    }
  }
  r = Math.max(0, Math.min(1, r))
  g = Math.max(0, Math.min(1, g))
  b = Math.max(0, Math.min(1, b))
  function lin(v) { return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  var lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return lum > 0.5 ? "#000000" : "#ffffff"
}

// Concise, fixed sync failure text. It never includes raw CLI output.
function syncErrorHint(error) {
  var code = typeof error === "string" ? error : String((error && error.code) || "")
  switch (code) {
  case "PLUGIN_PATH":
    return "Sync failed: plugin files are missing"
  case "CLI_MISSING":
    return "Sync failed: Ente CLI was not found"
  case "NOT_AUTHENTICATED":
    return "Sync failed: not logged in to the Ente CLI. Run ente account login --app auth"
  case "CLI_UNSUPPORTED":
    return "Sync failed: install Ente CLI 0.4.10 or newer"
  case "NETWORK":
    return "Sync failed: cannot reach Ente. Check your internet connection"
  case "CLI_TIMEOUT":
    return "Sync timed out. Check your connection and try again"
  case "CLI_CRASHED":
    return "Sync failed: the Ente CLI stopped unexpectedly"
  case "INVALID_JSON":
  case "INVALID_RESPONSE":
    return "Sync failed: the Ente CLI returned unreadable data"
  default:
    return "Sync failed. Your current accounts were kept"
  }
}

function errorHint(error) {
  if (!error)
    return ""
  var code = String(error.code || "")
  var hints = {
    CLI_MISSING: "Ente CLI was not found. Install Ente CLI v0.4.10 or newer, or set its full path in the plugin settings",
    NOT_AUTHENTICATED: "Ente CLI is not logged in. Run \"ente account login --app auth\" in a terminal, then open this popout again",
    NO_LOCAL_DATA: "No local Ente Auth data. Log in to the Ente CLI and sync once, then try again",
    CLI_UNSUPPORTED: "This Ente CLI does not support \"auth code\". Install Ente CLI v0.4.10 or newer",
    CLI_TIMEOUT: "The Ente CLI did not answer in time. Try again",
    CLI_CRASHED: "The Ente CLI stopped unexpectedly. Try again",
    NETWORK: "Could not reach Ente. Check your internet connection and try again",
    CLI_FAILED: "The Ente CLI could not read your codes. Check the Ente CLI setup and try again",
    INVALID_JSON: "The Ente CLI returned data this plugin cannot read. Check the Ente CLI version",
    INVALID_RESPONSE: "The Ente CLI returned an unexpected response. Check the Ente CLI version",
    VIEW_TIMEOUT: "The Ente CLI did not answer in time for one account",
    INVALID_OTP: "The Ente CLI returned a code in an unsupported format",
    INVALID_EXPIRY: "The Ente CLI returned an invalid expiry time",
    ID_MISMATCH: "The Ente CLI returned a code for a different account",
    HOTP_UNSUPPORTED: "HOTP codes are not available from the Ente CLI",
    PLUGIN_PATH: "The plugin files are incomplete. Reinstall the plugin"
  }
  var hint = hints[code] || ""
  var msg = String(error.message || "")
  if (hint)
    return hint + " (" + code + ")"
  return msg || code || "Error"
}

// ---------------------------------------------------------------------------
// Setup Diagnostics
//
// bin/ente-diag returns a small JSON object with whitelisted facts only.
// parseDiag keeps only those fields and drops everything else, so even a
// tampered helper output cannot carry account data or secrets into the UI or
// the report. buildDiagnostics turns the facts into fixed, translated check
// rows and a report that never contains raw CLI output.
// ---------------------------------------------------------------------------

function sanitizeVersion(v) {
  var s = cleanText(v, 48)
  if (!s)
    return ""
  if (!/^[0-9A-Za-z.+-]{1,32}$/.test(s))
    return ""
  return s
}

function cleanFileList(v) {
  var s = cleanText(v, 200)
  if (!s)
    return ""
  if (!/^[A-Za-z0-9_.-]+(,[A-Za-z0-9_.-]+)*$/.test(s))
    return ""
  return s
}

function statusLabel(status) {
  switch (String(status || "")) {
  case "passed":
    return "Passed"
  case "warning":
    return "Warning"
  case "failed":
    return "Failed"
  default:
    return "Not tested"
  }
}

function parseDiag(raw, exitCode, crashed, timedOut) {
  if (timedOut)
    return { ok: false, error: "DIAG_TIMEOUT" }
  if (crashed)
    return { ok: false, error: "DIAG_CRASHED" }
  if (exitCode === 126 || exitCode === 127)
    return { ok: false, error: "DIAG_MISSING" }
  if (exitCode !== 0)
    return { ok: false, error: "DIAG_FAILED" }
  var text = String(raw || "").trim()
  if (!text.length || text.length > 65536)
    return { ok: false, error: "DIAG_INVALID" }
  var data
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: "DIAG_INVALID" }
  }
  if (!isPlainObject(data) || data.ok !== true)
    return { ok: false, error: "DIAG_INVALID" }
  var cli = isPlainObject(data.cli) ? data.cli : {}
  var auth = isPlainObject(data.auth) ? data.auth : {}
  var clip = isPlainObject(data.clipboard) ? data.clipboard : {}
  var deps = isPlainObject(data.deps) ? data.deps : {}
  var plug = isPlainObject(data.plugin) ? data.plugin : {}
  var authStatus = String(auth.status || "failed")
  if (["ok", "empty", "not_authenticated", "no_local_data", "unsupported", "failed", "invalid_json", "missing"].indexOf(authStatus) < 0)
    authStatus = "failed"
  var login = String(auth.login || "unknown")
  if (["in", "out", "unknown"].indexOf(login) < 0)
    login = "unknown"
  return {
    ok: true,
    cli: {
      found: cli.found === true,
      isFile: cli.isFile === true,
      executable: cli.executable === true,
      version: sanitizeVersion(cli.version),
      versionOk: cli.versionOk === true,
      helpList: cli.helpList === true,
      helpView: cli.helpView === true
    },
    auth: { status: authStatus, login: login },
    clipboard: {
      wlCopy: clip.wlCopy === true,
      wlCopyExec: clip.wlCopyExec === true,
      wlPaste: clip.wlPaste === true,
      wlPasteExec: clip.wlPasteExec === true,
      wayland: clip.wayland === true,
      reachable: clip.reachable === true ? true : (clip.reachable === false ? false : null)
    },
    deps: {
      sh: deps.sh === true,
      timeout: deps.timeout === true,
      od: deps.od === true,
      tr: deps.tr === true,
      head: deps.head === true
    },
    plugin: {
      scriptsOk: plug.scriptsOk === true,
      filesOk: plug.filesOk === true,
      missingFiles: cleanFileList(plug.missingFiles),
      metadataOk: plug.metadataOk === true,
      metadataVersion: sanitizeVersion(plug.metadataVersion),
      idOk: plug.idOk === true,
      capabilitiesOk: plug.capabilitiesOk === true
    }
  }
}

function diagSettingIssues(settings) {
  var issues = []
  if (!isPlainObject(settings))
    return ["settings"]
  if (typeof settings.cliPath !== "string") {
    issues.push("cliPath")
  } else {
    var raw = settings.cliPath
    if (raw.length > 512 || /[\u0000-\u001f\u007f]/.test(raw) || raw.trim().charAt(0) === "-")
      issues.push("cliPath")
  }
  if (typeof settings.accountName !== "undefined") {
    if (typeof settings.accountName !== "string" || settings.accountName.charAt(0) === "-" || /[\u0000-\u001f\u007f]/.test(settings.accountName))
      issues.push("accountName")
  }
  if (typeof settings.sortMode !== "undefined" && ["recent", "alpha", "vault"].indexOf(String(settings.sortMode)) < 0)
    issues.push("sortMode")
  if (settings.clipboardClearSec !== null && typeof settings.clipboardClearSec !== "undefined" && typeof settings.clipboardClearSec !== "boolean" && settings.clipboardClearSec !== "") {
    var n = Number(settings.clipboardClearSec)
    if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n > 600)
      issues.push("clipboardClearSec")
  }
  return issues
}

function summarizeChecks(checks) {
  var list = Array.isArray(checks) ? checks : []
  var passed = 0
  var warning = 0
  var failed = 0
  var notTested = 0
  for (var i = 0; i < list.length; i++) {
    var s = list[i] && list[i].status
    if (s === "passed")
      passed++
    else if (s === "warning")
      warning++
    else if (s === "failed")
      failed++
    else
      notTested++
  }
  var overall = failed > 0 ? "failed" : (warning > 0 ? "warning" : (passed > 0 ? "passed" : "not_tested"))
  var overallText = overall === "failed" ? "Setup has problems" : (overall === "warning" ? "Setup works with warnings" : (overall === "passed" ? "Setup is ready" : "Not tested"))
  return {
    passed: passed,
    warning: warning,
    failed: failed,
    notTested: notTested,
    total: list.length,
    overall: overall,
    overallText: overallText
  }
}

function diagnosticReport(checks, summary, pluginVersion, cliVersion) {
  var list = Array.isArray(checks) ? checks : []
  var sum = summary || summarizeChecks(list)
  var lines = []
  lines.push("Ente Authenticator setup diagnostics")
  lines.push("Plugin version: " + (sanitizeVersion(pluginVersion) || "unknown"))
  lines.push("Ente CLI version: " + (sanitizeVersion(cliVersion) || "unknown"))
  lines.push("Overall status: " + sum.overallText)
  lines.push("Summary: " + sum.passed + " passed, " + sum.warning + " warning(s), " + sum.failed + " failed, " + sum.notTested + " not tested")
  for (var i = 0; i < list.length; i++) {
    var c = list[i] || {}
    lines.push("")
    lines.push("[" + statusLabel(c.status) + "] " + String(c.name || "Check"))
    lines.push("  " + String(c.explanation || ""))
    if (c.fix)
      lines.push("  Fix: " + String(c.fix))
  }
  lines.push("")
  lines.push("No codes, account names, tokens or secrets are included in this report.")
  return lines.join("\n")
}

function diagErrorInfo(err) {
  switch (String(err || "")) {
  case "DIAG_TIMEOUT":
    return { text: "Diagnostics timed out.", fix: "Run diagnostics again. If it keeps timing out, check the Ente CLI in a terminal." }
  case "DIAG_MISSING":
    return { text: "The diagnostics helper is missing or not executable.", fix: "Reinstall the plugin with Caelestia's Install from URL, or make the files in the bin folder executable." }
  case "DIAG_CRASHED":
    return { text: "The diagnostics helper stopped unexpectedly.", fix: "Reinstall the plugin, then run diagnostics again." }
  case "DIAG_INVALID":
    return { text: "The diagnostics helper returned unreadable data.", fix: "Reinstall the plugin, then run diagnostics again." }
  default:
    return { text: "The diagnostics helper exited with an error.", fix: "Reinstall the plugin, then run diagnostics again." }
  }
}

function buildDiagnostics(facts, settings, qmlFacts) {
  var f = facts && facts.ok === true ? facts : null
  var err = facts && facts.error ? String(facts.error) : "DIAG_FAILED"
  var cli = f && isPlainObject(f.cli) ? f.cli : {}
  var auth = f && isPlainObject(f.auth) ? f.auth : {}
  var clip = f && isPlainObject(f.clipboard) ? f.clipboard : {}
  var deps = f && isPlainObject(f.deps) ? f.deps : {}
  var plug = f && isPlainObject(f.plugin) ? f.plugin : {}
  var q = isPlainObject(qmlFacts) ? qmlFacts : {}
  var checks = []

  function add(id, name, status, explanation, fix) {
    checks.push({ id: id, name: name, status: status, statusLabel: statusLabel(status), explanation: explanation, fix: fix || "" })
  }

  var found = cli.found === true
  var isFile = cli.isFile === true
  var exec = cli.executable === true
  var canRun = found && isFile && exec
  var cliVersion = sanitizeVersion(cli.version)
  var pluginVersion = sanitizeVersion(plug.metadataVersion)
  var authStatus = String(auth.status || "missing")
  var login = String(auth.login || "unknown")
  var diagInfo = diagErrorInfo(err)

  // 1-4: Ente CLI
  if (!f)
    add("cli_found", "Ente CLI found", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (found)
    add("cli_found", "Ente CLI found", "passed", "The configured Ente CLI was found.", "")
  else
    add("cli_found", "Ente CLI found", "failed", "The Ente CLI was not found.", "Install Ente CLI 0.4.10 or newer, or set the full path of the ente executable in the Ente CLI path setting.")

  if (!f)
    add("cli_permissions", "Ente CLI permissions", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (!found)
    add("cli_permissions", "Ente CLI permissions", "not_tested", "Not tested: the Ente CLI was not found.", "")
  else if (!isFile)
    add("cli_permissions", "Ente CLI permissions", "failed", "The configured Ente CLI path is not a regular file.", "Set the Ente CLI path to the ente executable file.")
  else if (!exec)
    add("cli_permissions", "Ente CLI permissions", "failed", "The Ente CLI file is not executable.", "Make the Ente CLI file executable with chmod +x.")
  else
    add("cli_permissions", "Ente CLI permissions", "passed", "The Ente CLI is executable.", "")

  if (!f || !canRun)
    add("cli_version", "Ente CLI version", "not_tested", "Not tested: the Ente CLI is not available and executable.", "")
  else if (!cliVersion)
    add("cli_version", "Ente CLI version", "failed", "The Ente CLI version could not be read.", "Install Ente CLI 0.4.10 or newer from the official Ente releases.")
  else if (cli.versionOk === true)
    add("cli_version", "Ente CLI version", "passed", "Ente CLI version " + cliVersion + ".", "")
  else
    add("cli_version", "Ente CLI version", "failed", "Ente CLI version " + cliVersion + " is older than 0.4.10.", "Install Ente CLI 0.4.10 or newer from the official Ente releases.")

  if (!f || !canRun)
    add("cli_commands", "Ente CLI commands", "not_tested", "Not tested: the Ente CLI is not available and executable.", "")
  else if (cli.helpList === true && cli.helpView === true)
    add("cli_commands", "Ente CLI commands", "passed", "The auth code list and view commands accept the required options.", "")
  else
    add("cli_commands", "Ente CLI commands", "failed", "The Ente CLI does not support the required auth code commands.", "Install Ente CLI 0.4.10 or newer. The old Go CLI is not supported.")

  // 5-7: Ente authentication
  if (!f || !canRun)
    add("cli_login", "Ente login", "not_tested", "Not tested: the Ente CLI is not available and executable.", "")
  else if (login === "in") {
    if (authStatus === "not_authenticated")
      add("cli_login", "Ente login", "warning", "An Ente account exists, but the Ente Auth app is not logged in.", "Run ente account login --app auth in a terminal, then run diagnostics again.")
    else
      add("cli_login", "Ente login", "passed", "A logged-in Ente account exists on this device.", "")
  } else if (login === "out")
    add("cli_login", "Ente login", "failed", "No logged-in Ente account was found.", "Run ente account login --app auth in a terminal, then run diagnostics again.")
  else
    add("cli_login", "Ente login", "warning", "The Ente CLI login state could not be confirmed.", "Run ente account login --app auth in a terminal and make sure it succeeds.")

  if (!f || !canRun)
    add("auth_data", "Ente Auth data", "not_tested", "Not tested: the Ente CLI is not available and executable.", "")
  else if (authStatus === "ok")
    add("auth_data", "Ente Auth data", "passed", "Local Ente Auth data is available in offline mode.", "")
  else if (authStatus === "empty")
    add("auth_data", "Ente Auth data", "warning", "Local Ente Auth data is available, but Ente Auth has no codes to show.", "Add codes in the Ente Auth app, sync the Ente CLI once, then run diagnostics again.")
  else if (authStatus === "not_authenticated")
    add("auth_data", "Ente Auth data", "not_tested", "Not tested: the Ente CLI is not logged in.", "")
  else if (authStatus === "no_local_data")
    add("auth_data", "Ente Auth data", "failed", "No local Ente Auth data is available offline.", "Run ente auth code list once without --offline to sync, then run diagnostics again.")
  else if (authStatus === "unsupported")
    add("auth_data", "Ente Auth data", "not_tested", "Not tested: this Ente CLI does not support the auth code commands.", "")
  else if (authStatus === "invalid_json")
    add("auth_data", "Ente Auth data", "failed", "The Ente CLI returned Ente Auth data that could not be read.", "Update the Ente CLI to 0.4.10 or newer, then run diagnostics again.")
  else if (authStatus === "missing")
    add("auth_data", "Ente Auth data", "not_tested", "Not tested: the Ente CLI was not available.", "")
  else
    add("auth_data", "Ente Auth data", "failed", "The Ente CLI could not read local Ente Auth data.", "Check the Ente CLI login and local data, then run diagnostics again.")

  if (!f || !canRun)
    add("account_list", "Account list", "not_tested", "Not tested: the Ente CLI is not available and executable.", "")
  else if (authStatus === "ok")
    add("account_list", "Account list", "passed", "The account list was retrieved.", "")
  else if (authStatus === "empty")
    add("account_list", "Account list", "warning", "The account list is empty.", "Add codes in the Ente Auth app, sync the Ente CLI once, then run diagnostics again.")
  else if (authStatus === "not_authenticated")
    add("account_list", "Account list", "not_tested", "Not tested: the Ente CLI is not logged in.", "")
  else if (authStatus === "no_local_data")
    add("account_list", "Account list", "not_tested", "Not tested: local Ente Auth data is not available.", "")
  else if (authStatus === "unsupported")
    add("account_list", "Account list", "not_tested", "Not tested: this Ente CLI does not support the auth code commands.", "")
  else if (authStatus === "invalid_json")
    add("account_list", "Account list", "failed", "The account list could not be read.", "Update the Ente CLI to 0.4.10 or newer, then run diagnostics again.")
  else if (authStatus === "missing")
    add("account_list", "Account list", "not_tested", "Not tested: the Ente CLI was not available.", "")
  else
    add("account_list", "Account list", "failed", "The account list could not be retrieved.", "Check the Ente CLI setup, then run diagnostics again.")

  // 8-10: Clipboard
  if (!f)
    add("wl_copy_installed", "wl-copy installed", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (clip.wlCopy === true)
    add("wl_copy_installed", "wl-copy installed", "passed", "wl-copy was found.", "")
  else
    add("wl_copy_installed", "wl-copy installed", "failed", "wl-copy was not found.", "Install the wl-clipboard package with your system software manager (package name: wl-clipboard).")

  if (!f)
    add("wl_copy_executable", "wl-copy executable", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (clip.wlCopy !== true)
    add("wl_copy_executable", "wl-copy executable", "not_tested", "Not tested: wl-copy was not found.", "")
  else if (clip.wlCopyExec === true)
    add("wl_copy_executable", "wl-copy executable", "passed", "wl-copy is executable.", "")
  else
    add("wl_copy_executable", "wl-copy executable", "failed", "wl-copy is not executable.", "Reinstall wl-clipboard or fix its file permissions.")

  if (!f)
    add("clipboard_available", "Clipboard available", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (clip.wlCopyExec !== true || clip.wlPasteExec !== true)
    add("clipboard_available", "Clipboard available", "warning", "Clipboard tools are not ready.", "Install the wl-clipboard package with your system software manager (package name: wl-clipboard).")
  else if (clip.wayland !== true)
    add("clipboard_available", "Clipboard available", "warning", "A Wayland display was not found.", "Log in to a KDE Plasma Wayland session, then run diagnostics again.")
  else if (clip.reachable === true)
    add("clipboard_available", "Clipboard available", "passed", "The Wayland clipboard is available.", "")
  else
    add("clipboard_available", "Clipboard available", "warning", "Clipboard availability could not be confirmed without changing the clipboard.", "Check that wl-clipboard works in your Wayland session, then run diagnostics again.")

  // 11-14: Plugin configuration
  var issues = diagSettingIssues(settings)
  var settingsOk = isPlainObject(settings)
  if (!settingsOk || issues.indexOf("cliPath") >= 0)
    add("cli_path_setting", "Ente CLI path setting", "failed", "The Ente CLI path setting is not valid.", "Reset the Ente CLI path setting to ente or a full path to the ente executable.")
  else if (!f)
    add("cli_path_setting", "Ente CLI path setting", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (found)
    add("cli_path_setting", "Ente CLI path setting", "passed", "The configured Ente CLI path is valid.", "")
  else
    add("cli_path_setting", "Ente CLI path setting", "failed", "The configured Ente CLI path does not resolve to the Ente CLI.", "Set the Ente CLI path to the full path of the ente executable, or install the Ente CLI on PATH.")

  if (!f)
    add("backend_scripts", "Backend scripts", "failed", diagInfo.text, diagInfo.fix)
  else if (plug.scriptsOk !== true)
    add("backend_scripts", "Backend scripts", "failed", "A backend script is missing or not executable.", "Reinstall the plugin, or run chmod +x on the files in its bin folder.")
  else
    add("backend_scripts", "Backend scripts", "passed", "The plugin backend scripts are executable.", "")

  if (!settingsOk)
    add("settings_valid", "Plugin settings", "failed", "The plugin settings could not be read.", "Reload the Caelestia shell and run diagnostics again.")
  else if (issues.length > 0)
    add("settings_valid", "Plugin settings", "warning", "Some plugin settings are out of range; defaults are used instead.", "Reset the plugin settings in Nexus, then run diagnostics again.")
  else
    add("settings_valid", "Plugin settings", "passed", "The plugin settings are available and valid.", "")

  if (!f)
    add("dependencies", "Required tools", "not_tested", "Not tested: diagnostics did not run.", "")
  else {
    var depNames = ["sh", "timeout", "od", "tr", "head"]
    var missingDeps = []
    for (var di = 0; di < depNames.length; di++)
      if (!deps || deps[depNames[di]] !== true)
        missingDeps.push(depNames[di])
    if (missingDeps.length > 0)
      add("dependencies", "Required tools", "failed", "Missing required tools: " + missingDeps.join(", ") + ".", "Install the missing tools. They are part of coreutils and a POSIX shell.")
    else
      add("dependencies", "Required tools", "passed", "Required shell tools are available. No Python packages are needed.", "")
  }

  // 15-17: Caelestia integration
  if (!f)
    add("metadata_valid", "Plugin metadata", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (plug.metadataOk === true)
    add("metadata_valid", "Plugin metadata", "passed", "The plugin metadata is valid. Plugin version " + (pluginVersion || "unknown") + ".", "")
  else
    add("metadata_valid", "Plugin metadata", "failed", "The plugin metadata is missing or invalid.", "Reinstall the plugin so metadata.json is at the repository root.")

  if (!f)
    add("capabilities_declared", "Plugin capabilities", "not_tested", "Not tested: diagnostics did not run.", "")
  else if (plug.capabilitiesOk === true)
    add("capabilities_declared", "Plugin capabilities", "passed", "The required capabilities are declared: bar, process, clipboard, menu.", "")
  else
    add("capabilities_declared", "Plugin capabilities", "failed", "The plugin metadata is missing one or more required capabilities.", "Reinstall the plugin and allow its capabilities in Nexus.")

  var loaded = q.loaded === true
  var registered = q.registered === true
  var missingFiles = cleanFileList(plug.missingFiles)
  if (!f) {
    if (loaded && registered)
      add("plugin_registration", "Plugin registration", "warning", "The plugin is loaded, but its files could not be verified.", "Reinstall the plugin and run diagnostics again.")
    else
      add("plugin_registration", "Plugin registration", "failed", "The plugin registration could not be verified.", "Restart the Caelestia shell or reinstall the plugin, then run diagnostics again.")
  } else if (plug.filesOk !== true) {
    var missText = missingFiles ? " Missing: " + missingFiles.split(",").join(", ") + "." : ""
    add("plugin_registration", "Plugin registration", "failed", "Some plugin files are missing." + missText, "Reinstall the plugin with Caelestia's Install from URL.")
  } else if (loaded && registered)
    add("plugin_registration", "Plugin registration", "passed", "The plugin entry point is loaded and registered with Caelestia.", "")
  else if (loaded)
    add("plugin_registration", "Plugin registration", "warning", "The plugin is loaded, but its Caelestia registration hook did not report success.", "Restart the Caelestia shell, enable the plugin, then run diagnostics again.")
  else
    add("plugin_registration", "Plugin registration", "failed", "The plugin entry point is not loaded.", "Enable the plugin in Nexus and restart the Caelestia shell, then run diagnostics again.")

  var summary = summarizeChecks(checks)
  return {
    checks: checks,
    summary: summary,
    report: diagnosticReport(checks, summary, pluginVersion, cliVersion),
    pluginVersion: pluginVersion,
    cliVersion: cliVersion
  }
}

function buildDiagnosticsFromRaw(raw, exitCode, crashed, timedOut, settings, qmlFacts) {
  return buildDiagnostics(parseDiag(raw, exitCode, crashed, timedOut), settings, qmlFacts)
}
