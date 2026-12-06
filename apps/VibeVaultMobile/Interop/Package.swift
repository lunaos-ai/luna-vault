// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "VibeVaultMobileInterop",
    platforms: [.macOS(.v14)],
    dependencies: [.package(name: "vibe-vault", path: "../../..")],
    targets: [.executableTarget(
        name: "VibeVaultMobileInterop",
        dependencies: [.product(name: "VaultCore", package: "vibe-vault")],
        path: "Sources"
    )]
)
