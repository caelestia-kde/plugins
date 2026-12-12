# Polkit Agent

Polkit authentication dialog in the Caelestia style: fingerprint and password in one compact
Material You card.

- Fingerprint prompt that shows the request being authorised.
- “Use password” pill that morphs into the password field.
- Wrong password: the field shakes, clears and gets a red outline.
- `pam_faillock` notice; the password path is hidden while the account is locked.
- Password-only mode when fprintd is missing or has no enrolled fingerprints.
- 52 UI languages, selected from the system locale.

## Requirements

- Quickshell ≥ 0.3 (`Quickshell.Services.Polkit`).
- For the fingerprint: `pam_fprintd` in `/etc/pam.d/polkit-1`.

Source, documentation and screenshots in four languages:
<https://github.com/dev-eber/caelestia-polkit-agent>

## License

MIT
