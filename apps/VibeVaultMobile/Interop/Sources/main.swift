import Foundation
import VaultCore

// Public synthetic interoperability credentials. Never use them for real vaults.
let passphrase = "fixture only — long passphrase"
let recoveryKey = "VV-RK1-0123-4567-89AB-CDEF-0123-4567-89AB-CDEF-0123-4567-89AB-CDEF-0123-4567-89AB-CDEF"
let arguments = Array(CommandLine.arguments.dropFirst())
guard arguments.count == 2 else { fatalError("Usage: --generate PATH or --verify PATH") }
let url = URL(fileURLWithPath: arguments[1])
let date = Date(timeIntervalSince1970: 1_800_000_000)

if arguments[0] == "--generate" {
    let account = AuthenticatorAccount(
        issuer: "Interop Example", accountName: "fixture@example.invalid",
        secret: Data("not-a-real-totp-seed".utf8), createdAt: date, updatedAt: date
    )
    let snapshot = CloudSyncSnapshot(
        exportedAt: date, sourceHost: "Synthetic native fixture",
        secrets: [CloudSyncSecret(
            name: "Fixture recovery item", value: "synthetic-value-never-a-real-secret",
            createdAt: date, updatedAt: date, notes: "Unicode compatibility: שלום • café",
            mcpAllowed: false
        )], authenticatorAccounts: [account]
    )
    let encrypted = try CloudSync.encrypt(snapshot, passphrase: passphrase, recoveryKey: recoveryKey)
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try encrypted.write(to: url, options: .atomic)
    print("Native VaultCore fixture generated; contains synthetic data only.")
} else if arguments[0] == "--verify" {
    let data = try Data(contentsOf: url)
    let byPassword = try CloudSync.decrypt(data, passphrase: passphrase)
    let byRecovery = try CloudSync.decrypt(data, recoveryKey: recoveryKey)
    guard byPassword == byRecovery,
          byPassword.secrets.contains(where: { $0.name == "Fixture recovery item" && $0.value == "updated-by-mobile-fixture" }),
          byPassword.authenticatorAccounts.count == 1,
          byPassword.revisions.count == 1,
          byPassword.revisions[0].secret.name == "Fixture recovery item" else {
        fatalError("Mobile export did not preserve the expected synthetic snapshot.")
    }
    print("PASS: native VaultCore decrypts the mobile export with both credentials; history and authenticator data preserved.")
} else { fatalError("Unknown operation") }
