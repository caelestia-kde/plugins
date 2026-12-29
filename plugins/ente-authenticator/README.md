# Ente Authenticator for Caelestia

A taskbar widget and popout for Caelestia KDE that searches and copies codes from
[Ente Auth](https://ente.com/auth). It is based on the Proton Authenticator plugin
and uses the official **Ente CLI** as its only backend. Automatic refreshes read
local data in offline mode. The **Sync** button runs the online Ente CLI command
only when you click it.

No database access, no decryption and no custom crypto are done by this plugin.
It only runs the Ente CLI.

## 1. What the plugin does

- Adds a key icon to the Caelestia bar. Opening it lists your Ente Auth accounts.
- Fetches each TOTP or Steam code from the Ente CLI and shows a countdown.
- Copies a code on click or with the keyboard; it copies through stdin and can
  clear the clipboard later.
- Adds a **Sync** button with a sync icon. It runs the online Ente CLI list
  command once, reloads the account list and refreshes the codes.
- Includes **Setup Diagnostics**: a read-only check of the Ente CLI, Ente login,
  local Auth data, clipboard tools, plugin settings, backend scripts, metadata
  and registration, with a copyable safe report.
- Never stores codes on disk. Codes stay in memory only while the panel is open
  and are cleared at expiry.

## 2. Features

- Search by issuer, account or name. Pins and recent use are stored in
  Caelestia's settings store as account IDs and timestamps only.
- Up to two Ente CLI processes run at a time. The one-second timer only updates
  the countdown; it does not start a process.
- Leading zeroes, 6/8-digit TOTP codes and 5-character Steam codes are kept as
  text. Expired codes are removed from memory at once.
- Optional clipboard auto-clear and copy toast; optional close after copy.
- HOTP accounts are listed as `HOTP` but are never requested, because the Ente
  CLI does not generate HOTP values.
- **Sync** shows a loading indicator and an animated sync icon while it runs.
  It blocks double clicks, shows a short success or error message, and keeps the
  current list if the sync fails.
- Setup Diagnostics shows Passed, Warning, Failed or Not tested for each check,
  a summary, a fix hint for failures, **Run Diagnostics Again**, **Copy Report**
  and **Back to Accounts**. Its text is white or black, chosen from the panel
  background brightness so it stays readable.
- No Python runtime dependency. The helpers are POSIX `sh` scripts.

## 3. Requirements

- Caelestia KDE / Quickshell (metadata `shell-compat` minimum `2.6.2`). The
  plugin targets the same Caelestia plugin APIs as the Proton Authenticator
  plugin. See section 10 for runtime verification limits.
- Ente CLI **0.4.10 or newer** (the Rust CLI). The old Go CLI (0.3.x) does not
  have `ente auth code`.
- `wl-clipboard`, which provides `wl-copy` and `wl-paste`. On Nobara and Fedora:

  ```sh
  sudo dnf install wl-clipboard
  ```

- A Wayland session (KDE Plasma Wayland) for clipboard copy and clipboard
  checks.
- POSIX `sh` and standard tools: `timeout`, `od`, `tr`, `head`, `grep`, `sed`,
  `wc`. These are normally part of a Fedora/Nobara base install (coreutils,
  util-linux, grep, sed). No Python packages are needed.

## 4. Installing Ente CLI (Nobara / Fedora)

Install a release from the official Ente repository into your home directory.
This does not need root.

```sh
mkdir -p ~/Downloads ~/.local/opt/ente-cli/bin
cd ~/Downloads
curl -fLO https://github.com/ente/ente/releases/download/ente-cli-v0.4.10/ente-cli-v0.4.10-linux-amd64.tar.gz
curl -fLO https://github.com/ente/ente/releases/download/ente-cli-v0.4.10/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf ente-cli-v0.4.10-linux-amd64.tar.gz -C ~/.local/opt/ente-cli/bin
chmod +x ~/.local/opt/ente-cli/bin/ente
~/.local/opt/ente-cli/bin/ente --version
```

Replace `amd64` with `arm64` on ARM systems. The last command must print
`ente 0.4.10` or newer.

If you want the command on your shell `PATH`:

```sh
echo 'export PATH="$HOME/.local/opt/ente-cli/bin:$PATH"' >> ~/.bashrc
```

A GUI session started by the display manager may not read `~/.bashrc`. If the
plugin cannot find `ente`, set the **Ente CLI path** setting to the full path
instead (section 7). Do not install the old Go CLI (0.3.x); if an old `ente`
is already on `PATH`, remove it or point the setting at the new binary.

Check that the binary works:

```sh
~/.local/opt/ente-cli/bin/ente --version
~/.local/opt/ente-cli/bin/ente auth code list --help
~/.local/opt/ente-cli/bin/ente account list --help
```

## 5. Authenticating the Ente CLI

Do this once in a terminal. The plugin never asks for your Ente password and
never changes your login state.

```sh
~/.local/opt/ente-cli/bin/ente account login --app auth
~/.local/opt/ente-cli/bin/ente auth code list
```

- `account login --app auth` logs the CLI in to your Ente Auth account. It may
  ask for your email, password and a second-factor step in the terminal.
- `auth code list` syncs local data once. **This terminal command prints codes
  in your terminal**, so run it in a private terminal. The plugin reads codes
  with `--offline --no-input`. Diagnostics use `--offline --no-input` too and
  never print codes.
- Later automatic refreshes read the locally synchronised data. You can refresh
  it from the panel with **Sync**, which runs the online list command once.

Confirm that offline access works:

```sh
~/.local/opt/ente-cli/bin/ente auth code list --json --offline --no-input --all
~/.local/opt/ente-cli/bin/ente account list --json --offline --no-input
```

If you have more than one Ente CLI account, `ente account list` shows them.
Either select the account in the CLI or set **Ente CLI account name** in the
plugin settings. That value is passed as `--account NAME`. Leave it empty to use
the CLI's selected account.

## 6. Installing the plugin through Caelestia

### Install from URL (GitHub repository)

The repository root contains `metadata.json`, which Caelestia's **Install from
URL** needs. The intended installation URL is:

```text
https://github.com/USERNAME/ente-authenticator
```

Replace `USERNAME` with the GitHub user or organisation that hosts the
repository. Enter that URL exactly as shown. Do not add a branch path, a
release archive link or a subdirectory path.

1. Open **Nexus** (Meta, then `Settings` or the Nexus shortcut).
2. Go to **Plugins → Install from URL** and paste the repository URL.
3. Install **Ente Authenticator**. Caelestia clones the repository, reads
   `metadata.json` from the root and moves it to
   `~/.config/caelestia/plugins/ente-authenticator/`.
4. Open **Plugins → Installed**, switch **Ente Authenticator** on and allow the
   capability prompt (`bar`, `process`, `clipboard`, `menu`).
5. Open **Taskbar → Toggle & rearrange** and enable **Ente Authenticator**.
6. Optionally rebind the shortcut in **Shortcuts** (default: `Meta+Ctrl+U`).
7. If the shell does not pick up the plugin, run `caelestia shell restart`.

### Manual install from a release ZIP

Download `ente-authenticator-v1.1.0.zip` and, if present,
`ente-authenticator-v1.1.0.zip.sha256` from the Releases page. Verify and unpack:

```sh
cd ~/Downloads
sha256sum --check ente-authenticator-v1.1.0.zip.sha256
mkdir -p ~/.config/caelestia/plugins
unzip -o ente-authenticator-v1.1.0.zip -d ~/.config/caelestia/plugins/
chmod +x ~/.config/caelestia/plugins/ente-authenticator/bin/*
```

The ZIP has one top-level folder, `ente-authenticator/`, and `metadata.json` is
directly inside it. Then enable the plugin in Nexus as in the steps above.

## 7. Configuring a custom Ente CLI path

Open **Nexus → Plugins → Ente Authenticator** and edit **Ente CLI path**.

- Default: `ente` (looked up on the shell's `PATH`).
- Full path example: `~/.local/opt/ente-cli/bin/ente` or
  `/home/YOUR_USER/.local/opt/ente-cli/bin/ente`. A leading `~/` is expanded by
  the plugin helpers. If the `ente` command is on `PATH` but the shell cannot
  find the CLI, use the full path.
- The value must be a command or path, not an option. It must not start with
  `-`. Do not put other flags or arguments in this field.
- **Ente CLI account name** is optional. If set, it is passed after the
  subcommand as `--account NAME`. It must not start with `-`.

Other settings:

| Setting | Default | Effect |
| --- | --- | --- |
| Ente CLI path | `ente` | Command or full path of the Ente CLI. `~/` is expanded. |
| Ente CLI account name | empty | Passed as `--account`. Empty uses the CLI's selected account. |
| Sort accounts | recent | Recently copied, alphabetical, or Ente order. |
| Close after copying | on | Close the popout after a code is copied. |
| Toast after copying | on | Show a notification when a code is copied. |
| Clear clipboard after (seconds) | 20 | Auto-clear the copied code. `0` keeps it until replaced. |

After changing a setting, open the panel and click **Run Diagnostics** to check
it. Pins and recents are stored in Caelestia's settings store and contain only
account IDs and timestamps, never codes.

## 8. Syncing accounts and running Setup Diagnostics

### Sync

1. Open the panel from the bar or with `Meta+Ctrl+U`.
2. Click the **Sync** icon button in the panel footer, next to **Run Diagnostics**.
3. While sync runs, a small loading indicator and the animated sync icon are
   shown. The button is disabled so a second sync cannot start.
4. On success, the panel shows "Synced. Accounts are up to date." and reloads
   the account list and codes. The TOTP countdowns restart from the new data.
5. On failure, a short message explains the problem. The current account list
   and codes stay in place. No local data is removed or overwritten.

Sync runs `ente auth code list --json --no-input --all` once, only when you
click the button. It is asynchronous and does not start a background service.
If you set **Ente CLI account name**, the value is passed as `--account NAME`.
Normal automatic refreshes (opening the panel, code expiry and retries) still
use the offline command with `--offline --no-input`.

### Setup Diagnostics

1. Open the panel.
2. Click **Run Diagnostics** in the panel footer, next to the Sync icon button.
3. The account view is replaced by the read-only diagnostics view. Codes loaded
   in memory are cleared and the one-second countdown timer stops while
   diagnostics is shown. Diagnostics text is white or black, chosen from the
   panel background color.
4. Read the status, explanation and fix for each check. Use the summary card for
   the overall result and the counts.
5. Click **Copy Report** to copy a safe text report to the clipboard. Click
   **Run Diagnostics Again** to check again after a fix. Click **Back to
   Accounts** to leave diagnostics and reload the panel.

Checks and statuses: **Passed**, **Warning**, **Failed** or **Not tested**.
The overall status is **Setup is ready** (no failures or warnings),
**Setup works with warnings** (warnings only), **Setup has problems** (at least
one failure) or **Not tested** when no check ran.

| Check | What it verifies |
| --- | --- |
| Ente CLI found | The configured CLI command or path exists. |
| Ente CLI permissions | The CLI is a regular file and is executable. |
| Ente CLI version | The version can be read and is 0.4.10 or newer. |
| Ente CLI commands | `auth code list --help` and `auth code view --help` accept the required options. |
| Ente login | `account list --json --offline --no-input` shows a logged-in account. |
| Ente Auth data | Local Auth data is readable offline (`auth code list --json --offline --no-input --all`). An empty list warns; it is not treated as an auth failure. |
| Account list | The offline account list can be read. An empty list warns separately from login failure. |
| wl-copy installed | `wl-copy` is found on `PATH`. |
| wl-copy executable | `wl-copy` has execute permission. |
| Clipboard available | `wl-paste --list-types` works in a Wayland session. This only reads MIME types; it never reads clipboard text. |
| Ente CLI path setting | The configured path setting is valid and resolves to the CLI. |
| Backend scripts | `bin/ente-run`, `bin/ente-clipcheck` and `bin/ente-diag` exist and are executable; the diagnostics helper itself can run. |
| Plugin settings | Settings exist and are in range (`sortMode`, `clipboardClearSec`, path/account values). |
| Required tools | `sh`, `timeout`, `od`, `tr` and `head` are available. |
| Plugin metadata | `metadata.json` at the plugin root has a valid id, version, UI entries and file checks. |
| Plugin capabilities | The metadata declares `bar`, `process`, `clipboard` and `menu`. |
| Plugin registration | The plugin entry point is loaded, its files exist and its Caelestia registration hook ran. Where a capability grant cannot be read from QML, the check reports what it can verify. |

What the copied report contains: plugin version, Ente CLI version, overall
status, pass/warning/failure/not-tested counts, and for each check its status,
name, safe explanation and fix hint. The report is built only from fixed text
and whitelisted facts. It never contains OTP codes, account names, emails,
account IDs, tokens, secrets, raw CLI output, raw stderr, filesystem paths or
the clipboard contents. Copying the report writes it to the clipboard with
`wl-copy` through stdin. The report has no secrets and is not auto-cleared.

Diagnostics safety rules:

- Read-only: no network requests; all CLI calls use `--offline --no-input`.
- Never calls `auth code view` with an account ID; it only runs `view --help`.
- Never displays, logs, copies or reports OTP values.
- Never logs in, logs out, exports, imports or changes Ente account data.
- Never installs packages or changes system configuration.
- Never reads clipboard contents and never writes the clipboard unless you
  click **Copy Report**.
- Sanitizes helper output: only boolean facts, fixed enum values, a sanitized
  version and fixed check messages are kept. Raw stderr is used only inside the
  helper to classify an error and is never printed.

## 9. Troubleshooting common errors

Run **Run Diagnostics** first. Each failed or warning check gives a fix hint.
After a fix, click **Run Diagnostics Again**. Diagnostics never installs
packages or edits files for you. If **Sync** fails, the current account list is
kept. Check your internet connection and Ente CLI login, then try **Sync**
again.

| Problem / check | What to do |
| --- | --- |
| **Sync** fails or says it cannot reach Ente | Check your internet connection and Ente CLI login. The current account list stays in place on failure. Retry with **Sync**, or run `ente auth code list --json --no-input --all` once in a private terminal to refresh local data. |
| **Ente CLI found: Failed**; panel says Ente CLI was not found | Install Ente CLI 0.4.10 or newer (section 4), or set **Ente CLI path** to the full path of the executable (section 7). In a GUI session `PATH` may not include `~/.local/opt/ente-cli/bin`. |
| **Ente CLI permissions: Failed** | The file is not executable or the path is a directory. Fix it: `chmod +x ~/.local/opt/ente-cli/bin/ente`, and make sure **Ente CLI path** points to the `ente` file, not its folder. |
| **Ente CLI path setting: Failed** | Reset the setting to `ente` or a full path such as `~/.local/opt/ente-cli/bin/ente`. A value starting with `-` or containing control characters is rejected. |
| **Ente CLI version: Failed** / **Ente CLI commands: Failed** | The CLI is older than 0.4.10 or is the old Go CLI. Install 0.4.10 or newer. If an old `ente` is on `PATH`, remove it or set the full path to the new binary. |
| **Ente login: Failed**; panel says not logged in | Log in once in a terminal: `~/.local/opt/ente-cli/bin/ente account login --app auth`. Then run diagnostics again. If you set **Ente CLI account name**, leave it empty or set it to a name shown by `ente account list`. |
| **Ente login: Warning**; account exists but Ente Auth app is not logged in | Log in with `ente account login --app auth`, then run diagnostics again. If you use several CLI accounts, make sure the selected one has the Auth app. |
| **Ente Auth data: Failed** (no local data offline) | Sync local data once without `--offline`: `ente auth code list` in a private terminal. Check the login with `ente account login --app auth`. Then run diagnostics again. |
| **Account list: Warning** (empty list) | The CLI is logged in but there are no codes in local Ente Auth data. Add codes in the Ente Auth app, sync the CLI once with `ente auth code list`, then run diagnostics again. This is different from a login failure. |
| **wl-copy installed: Failed** or **wl-copy executable: Failed** | Install or reinstall wl-clipboard on Nobara/Fedora: `sudo dnf install wl-clipboard` or `sudo dnf reinstall wl-clipboard`. Check with `command -v wl-copy`. |
| **Clipboard available: Warning** | Log in to a KDE Plasma Wayland session. Check that `wl-paste --list-types` exits successfully. Diagnostics only reads MIME types; it never changes the clipboard. If the check says availability could not be confirmed, test copying a code in the panel. |
| **Plugin settings: Warning / Failed** | Some settings are out of range or unreadable. In Nexus, reset the plugin settings to defaults (CLI path `ente`, clear clipboard 20, sort `recent`). Reload the Caelestia shell and run diagnostics again. |
| **Backend scripts: Failed**; diagnostics helper missing or timed out | Reinstall the plugin. For a manual install, ensure the script files are executable: `chmod +x ~/.config/caelestia/plugins/ente-authenticator/bin/*`. If diagnostics timed out, test `ente --version` and `ente auth code list --offline --no-input --json --all` in a terminal; a slow or hanging CLI can exceed the diagnostics time limit. |
| **Required tools: Failed** | Install the base shell tools: `sudo dnf install coreutils util-linux grep sed`. These are normally already installed. |
| **Plugin metadata / Plugin capabilities: Failed** | The installed folder is incomplete or its `metadata.json` is invalid. Reinstall with **Install from URL**; keep `metadata.json` directly in the repository root. Allow the capabilities in Nexus. |
| **Plugin registration: Failed** | Enable the plugin in Nexus and restart the shell: `caelestia shell restart`. If files are missing, reinstall. A warning that the registration hook did not report success can mean the plugin is loaded but the shell needs a restart. |
| **Copy Report** does not work | `wl-copy` must be installed and the session must be Wayland; see the clipboard checks in diagnostics. |
| Panel says "No accounts" or codes do not load | Use the login steps in section 5, then click **Sync** or run diagnostics. Check **Ente CLI account name** if you have multiple CLI accounts. |
| Codes show `HOTP` with no value | The Ente CLI does not generate HOTP codes. This is expected; see section 10. |

## 10. Known limitations

- **HOTP codes** cannot be shown. The Ente CLI lists HOTP entries but does not
  generate values, so the plugin lists them without a code and never requests
  them.
- **Code period**: the CLI JSON has no `period` field. The countdown assumes 30
  seconds until the first expiry refresh; custom periods correct themselves after
  that first refresh.
- **Automatic refresh is offline**: codes come from the last synchronised Ente
  CLI data. Sync runs online only when you click **Sync**. The plugin never syncs
  in the background and makes no network request otherwise. Sync needs a working
  internet connection and a logged-in Ente CLI.
- **Old Go CLI (0.3.x)** is not supported. Setup Diagnostics and the panel show
  hints to install Ente CLI 0.4.10 or newer.
- **No local PIN lock** like the Proton plugin: the Ente CLI login is the gate.
  Codes stay in memory only while the popout is open and are cleared when it
  closes or diagnostics opens.
- **Setup Diagnostics is not a repair tool**: it does not install packages, run
  `chmod`, edit settings, log in or sync. It reports a fix hint only.
- **Capability grant**: Caelestia controls the capability prompt. Diagnostics can
  verify that the metadata declares the required capabilities and that the entry
  point loaded and ran its registration hook, but it cannot directly read the
  shell's capability grant.
- **Diagnostics scope**: it checks that local data and the account list can be
  read. It does not request a code, does not test copying a code in the panel and
  does not read clipboard text. Actual code retrieval is exercised when you open
  the panel.
- **Clipboard check**: availability uses `wl-paste --list-types` only, so a
  compositor that denies clipboard reads without a real selection can report a
  warning even when copying works.
- **Caelestia runtime verification**: the plugin targets the Caelestia plugin
  API used by the Proton Authenticator plugin (`shell-compat` minimum 2.6.2), but
  it has not been tested on every Caelestia version, theme or multi-monitor
  setup. Test it in your Caelestia session and use Setup Diagnostics for setup
  problems.
- The plugin lists all codes with `--all` and filters in memory, so more than 100
  accounts work.

## How it works

- Opening the popout starts one `ente auth code list --json --offline --no-input --all` call.
- Then one `ente auth code view ACCOUNT_ID --json --offline --no-input` call per TOTP or
  Steam account, at most two at a time. Account IDs are always used, never display names.
- The account list and codes are kept in memory only. `validUntil` drives each code's
  countdown and the progress bar. The 30-second period is learned from the first refresh.
- A one-second QML timer updates the countdown while the popout is open. It does not
  start a process. CLI calls happen only when a code expires or a failed account is due
  for a retry (5 s, 10 s, 20 s, 40 s, then 60 s). The timer stops while diagnostics is open.
- On expiry the OTP string is cleared from memory at once, then that one account is
  refreshed.
- Closing the popout cancels running processes, stops timers and clears the list and
  codes from memory after a short delay.
- **Sync** runs `ente auth code list --json --no-input --all` once online, then
  reloads codes with the same offline `view` calls. A 30-second watchdog stops a
  stuck sync. On failure the old list stays in memory and loaded entries retry.
- **Run Diagnostics** clears loaded codes, cancels account requests, runs
  `bin/ente-diag` once (which makes read-only CLI calls with `--offline --no-input`)
  and shows the result. **Back to Accounts** reloads the account list.
- Codes are copied through `wl-copy --sensitive` via stdin (never on the command line).
  The clipboard is cleared later only if it still holds the exact copied code.

## Security notes

- OTP values and secrets are never written to disk and never logged.
- OTP values are never passed as command-line arguments.
- CLI errors are mapped to fixed messages; raw CLI stderr is not shown or logged.
- The plugin stores no Ente credentials and never asks for a password.
- Only the official Ente CLI is used. Automatic and code retrieval calls use
  `--offline --no-input`. The Sync button runs one online list call with
  `--no-input` when you click it. No sync daemon or background network call is
  used.
- No OTP value is ever passed to Sync or to any command line.
- Setup Diagnostics is read-only and safe to share: its copied report contains
  only versions, dependency availability, check statuses and sanitized messages.
  It never contains OTPs, account names, emails, account IDs, tokens, raw CLI
  output or clipboard contents.

## Repository structure

```text
ente-authenticator/
├── .gitignore
├── LICENSE
├── README.md
├── metadata.json
├── qmldir
├── main.qml
├── BarWidget.qml
├── Popout.qml
├── AccountRow.qml
├── Diagnostics.qml
├── Service.qml
├── ViewWorker.qml
├── Clipboard.qml
├── EnteBridge.qml
├── EntePaths.qml
├── Model.js
├── icon.svg
├── bin/
│   ├── ente-run
│   ├── ente-clipcheck
│   └── ente-diag
└── tests/
    ├── mock-ente
    ├── model.test.mjs
    ├── integration.test.mjs
    ├── sync.test.mjs
    └── diagnostics.test.mjs
```

`metadata.json` must stay directly in the repository root so Caelestia's
Install from URL can find it. `qmldir` declares the `EnteBridge` and `EntePaths`
singletons. `Diagnostics.qml` is a normal local component.

## Development and tests

Tests use a mock Ente CLI (`tests/mock-ente`) and fake OTP values only. They never
contact Ente and contain no real account data. Node.js 20 or newer is needed for
the tests only; the plugin itself needs no Node.js or Python.

Run from the repository root:

```sh
node --test tests/*.test.mjs
```

Shell syntax check:

```sh
sh -n bin/ente-run && sh -n bin/ente-clipcheck && sh -n bin/ente-diag
```

Covered by the tests: missing CLI, CLI permissions, old CLI, not logged in,
empty account list, multiple accounts, duplicate display names, expired codes,
leading zeroes, Steam codes, HOTP, search, copy validation, invalid JSON, view
failures, timeouts, repeated open/close, account ID usage, no OTP in arguments,
clipboard matching, every diagnostic status, helper failure modes, report
sanitization, missing plugin files, missing metadata, the online sync command,
successful sync list and code refresh, failed sync list preservation, the sync
concurrency guard, contrast text colors and QML delimiter checks. QML runtime
checks require a live Caelestia/Quickshell session.

## License

GPL-3.0-or-later, same as the original Proton Authenticator plugin. See `LICENSE`.
