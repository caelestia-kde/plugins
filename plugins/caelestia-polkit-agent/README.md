# Polkit Agent

Polkit authentication dialog in the Caelestia style: fingerprint and password in one compact
Material You card.

- Fingerprint prompt that shows the request being authorised.
- “Use password” pill that morphs into the password field.
- Wrong password: the field shakes, clears and gets a red outline.
- `pam_faillock` notice; the password path is hidden while the account is locked.
- Password-only mode when fprintd is missing or has no enrolled fingerprints.
- 52 UI languages, selected from the system locale.

## Disable the stock agent

On Plasma 6 the KDE agent is a user service that a re-login starts again unless it is masked:

```bash
systemctl --user stop plasma-polkit-agent.service
systemctl --user mask plasma-polkit-agent.service
```

If another agent still owns the polkit subject, the plugin cannot register and shows a desktop
notification saying so.

## Requirements

- Quickshell ≥ 0.3 (`Quickshell.Services.Polkit`).
- For the fingerprint: `pam_fprintd` in `/etc/pam.d/polkit-1`.

Source, documentation and screenshots in four languages:
<https://github.com/dev-eber/caelestia-polkit-agent>

## License

MIT
