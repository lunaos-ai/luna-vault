# Mobile design

VibeVault Mobile is a personal vault that remains usable when the user's Macs are unavailable. The first release is an installable offline web app for iPhone and Android, using the existing encrypted desktop backup format.

- [x] Match the desktop app's indigo identity: indigo #4F46E5, deep ink #20243D, pale lavender #F2F3FA, white #FFFFFF, muted slate #62677D, green #187950.
- [x] Use the phone's system UI font for familiar controls and large, legible item names. Monospace is reserved for revealed credentials.
- [x] Use a narrow, left-aligned workspace: vault name and lock action, search, a plain list, and a reachable bottom add action. Recovery and backup actions live in a separate panel.
- [x] Make the distinctive element a simple double-V vault mark; avoid decorative dashboards, invented security scores, or fake device activity.
- [x] Show secret values only after explicit reveal. Remove decrypted UI when the app enters the background. Respect reduced motion, safe areas, keyboard focus, and 44px touch targets.

Review: this is a utility app, so a marketing hero or identical feature cards would impede recovery. The unlocked screen prioritizes the user's actual items; first launch explains opening a desktop backup and creating a new vault. Imported authenticator data and history are preserved even when not editable in this first UI.

Layout:

```
VibeVault                 Lock
My vault
[ Search items               ]
Item name                  ›
Item name                  ›

Vault       Backup       + Add
```
