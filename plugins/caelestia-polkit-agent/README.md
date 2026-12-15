# Polkit Agent

Polkit authentication dialog in the Caelestia style: fingerprint and password in one compact
Material You card.

- Fingerprint prompt that shows the request being authorised.
- “Use password” pill that morphs into the password field.
- Wrong password: the field shakes, clears and gets a red outline.
- `pam_faillock` notice; while the account is locked the password field hides only when a fingerprint
  path exists, so a machine without one can still log in.
- Password-only mode when fprintd is missing or has no enrolled fingerprints.
- `sudo -A` prompts through `askpass.py`; the same card and fingerprint prompt serve sudo and su.
- 52 UI languages, selected from the system locale.

## The stock agent

On Plasma 6 the KDE agent owns the polkit subject, and polkitd refuses a second agent. Enabling
this plugin stops `plasma-polkit-agent.service` and masks it itself, so a re-login cannot bring the
KDE agent back. If you remove the plugin, restore it:

```bash
systemctl --user unmask plasma-polkit-agent.service
systemctl --user start plasma-polkit-agent.service
```

If another agent still owns the polkit subject, the plugin cannot register and shows a desktop
notification saying so.

## Requirements

- Quickshell ≥ 0.3 (`Quickshell.Services.Polkit`).
- For the fingerprint: `pam_fprintd` in `/etc/pam.d/polkit-1`.
- glib2 (`gdbus`) for the fingerprint card during sudo.

## Sudo (askpass)

Point `SUDO_ASKPASS` at the helper that ships next to `main.qml`:

```bash
SUDO_ASKPASS=~/.config/caelestia/plugins/caelestia-polkit-agent/askpass.py sudo -A apt upgrade
```

The same card asks for the password: a wrong one shakes the field when sudo re-prompts, and Cancel
or Esc aborts the request. The helper asks the running shell over a private socket in
`XDG_RUNTIME_DIR` and prints the password back to sudo; if the shell or the plugin is not running it
falls back to kdialog or zenity. With `pam_fprintd` in `/etc/pam.d/sudo`, the card also shows the
same pulsing fingerprint state while sudo waits for a finger.

Source, documentation and screenshots in four languages:
<https://github.com/dev-eber/caelestia-polkit-agent>

## License

MIT
