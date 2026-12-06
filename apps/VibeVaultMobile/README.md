# VibeVault Mobile

An installable offline web app for iPhone and Android. Open an encrypted desktop `.vvsync` backup, or create a separate vault for passwords and recovery keys. No account, backend vault service, analytics, or runtime dependencies are used.

## Use on a phone

1. Open [VibeVault Mobile](https://vibevault-mobile.lunaos.ai/). On iPhone use Safari → Share → Add to Home Screen. On Android use Chrome → Install app / Add to Home screen.
2. Open the installed app from its icon. Browser and installed-app storage can differ, so import the backup in the installed app.
3. In desktop VibeVault, export an encrypted `.vvsync` backup. Transfer that encrypted file to the phone using your chosen file-transfer service.
4. Choose **Open a desktop backup**, select the file, and privately enter its backup passphrase or `VV-RK1` VibeVault recovery key.
5. Wait for **Ready offline**. Test reopening and unlocking the installed app in airplane mode before depending on it.
6. Download an encrypted backup after mobile edits. Import it on another device when wanted. This release has manual transfer, not automatic synchronization.

New mobile vaults require a passphrase of at least 16 characters and a separately saved VibeVault recovery key. Neither the app nor its host can reset a forgotten passphrase without a recovery-protected backup and its matching key.

## Mac recovery items

Store four distinct items, using each Mac's actual device name:

- Local Mac — backup administrator (`shacbreak` username in notes, its password as the value).
- Local Mac — FileVault recovery key.
- Remit Mac — backup administrator (`shacbreak` username in notes, its own password as the value).
- Remit Mac — FileVault recovery key.

A Mac FileVault key is different from the VibeVault `VV-RK1` backup recovery key. Enter actual credentials privately; do not send them in chat or commit them to this repository. Verify each FileVault key against its Mac, and keep the vault's passphrase/recovery key independently accessible.

For an Intune-managed Mac, retrieve its current escrowed key through Company Portal if available. Managed keys may rotate; update the stored copy after rotation. Do not independently rotate a managed key merely to create a mobile copy.

## Development and deployment

```sh
cd apps/VibeVaultMobile
node scripts/serve.mjs       # localhost:8846, no dependencies
node scripts/icons.mjs       # deterministic PNG icons
node scripts/stamp.mjs       # update cache revision after asset changes
npm run check
npm test                    # Node 22+, checked-in synthetic native fixture
```

Heavy builds/tests in the user's workspace run through `agent-remote-build`, following its snapshot and cleanup rules. `scripts/check-remote.sh` compiles the real desktop VaultCore fixture generator, runs the Node tests in a bounded Kiri container, then decrypts the edited mobile export using real VaultCore. It uses only synthetic credentials and keeps runtime dependencies out of the web app.

Deploy the `web/` directory on its own HTTPS origin. The included `wrangler.jsonc` defines an assets-only Worker named `vibevault-mobile`; it does not change the existing marketing Worker, desktop release, or vault data. After verification:

```sh
wrangler deploy --config wrangler.jsonc
```

The canonical phone installation address is `https://vibevault-mobile.lunaos.ai/`. If you already saved a vault at the older workers.dev address, export its encrypted backup there and import it at the new address; browser storage is not transferred automatically.

Keep the origin stable after installation: IndexedDB storage and service workers are origin-bound. Review and publish all app updates carefully, because code served by this origin can access an unlocked vault. Security headers are in `web/_headers`; the document additionally forbids connection requests via its CSP. The service worker caches only a fixed list of application files. Updates wait for existing app windows to close.

## Compatibility and limits

- Reads desktop envelope versions 1 and 2; snapshot versions 1–3. Writes the existing envelope type and snapshot version 3.
- Matches desktop PBKDF2-SHA256 (600,000 iterations on creation), HKDF-SHA256 context strings, AES-256-GCM wrapping, and `VV-RK1` recovery keys.
- Preserves standalone authenticators, attached TOTP fields, revision history, and AI-access flags. The first UI displays and edits saved password/key items; authenticator management is not included.
- Stores only encrypted envelope text in IndexedDB. Decryption keys are non-extractable Web Crypto keys held in memory. No key, passphrase, or plaintext item is deliberately persisted by the app.
- Locks on background/page exit and after two minutes of inactivity. Reveal hides after 30 seconds. JavaScript garbage collection does not provide a guarantee of immediate memory erasure.
- Explicit copy writes to the system clipboard. It is not a guaranteed-expiring clipboard; other apps may read copied values.
- File import is bounded to 16 MiB. Replacement requires confirmation; failed decryption or a failed database transaction leaves the previous saved vault intact. Concurrent saves use compare-and-swap to reject lost updates.
- Clearing browser storage, deleting the installed app, or storage eviction may remove the phone's copy. Keep an external encrypted backup and independently stored recovery material.
- No biometric unlock, OS password autofill extension, native app-store package, automatic cloud sync, or remote recovery service is claimed in this first release.

The implementation and synthetic interoperability tests are reviewable in this repository. Device-specific iPhone/Android installation and offline checks remain required before trusting a particular phone as a recovery copy.
