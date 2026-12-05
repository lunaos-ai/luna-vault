# typed: false
# frozen_string_literal: true

# Homebrew formula for vibe-vault CLI + MCP/browser helpers.
# Install (when published to the tap):
#   brew tap finsavvyai/tap
#   brew install vibevault
#
# Cloud Sync import for current backups needs 0.2.3+. Until that tag is
# published to the tap, install from HEAD:
#   brew uninstall vibevault
#   brew install --HEAD vibevault

class Vibevault < Formula
  desc "Local-first macOS secrets for AI coding — Keychain, MCP audit, provider sync"
  homepage "https://vibevault.lunaos.ai/"
  url "https://github.com/lunaos-ai/luna-vault/archive/refs/tags/v0.2.2.tar.gz"
  sha256 "3def3b590028976c7c276976fb5d3325d116f044d3cfcc4db1aa3e53bab89244"
  version "0.2.2"
  license "MIT"
  head "https://github.com/lunaos-ai/luna-vault.git", branch: "main"

  depends_on xcode: ["15.0", :build]
  depends_on macos: :sonoma

  def install
    system "swift", "build", "-c", "release", "--product", "vibevault"
    system "swift", "build", "-c", "release", "--product", "vibevault-mcp"
    system "swift", "build", "-c", "release", "--product", "vibevault-browser-host"
    bin.install ".build/release/vibevault"
    bin.install ".build/release/vibevault-mcp"
    bin.install ".build/release/vibevault-browser-host"
  end

  def caveats
    <<~EOS
      For Cloud Sync import of current backups, use 0.2.3+:
        brew uninstall vibevault
        brew install --HEAD vibevault
        vibevault --version

      Install or update the menu-bar app:
        open https://vibevault.lunaos.ai/download

      Wire Cursor / VS Code MCP:
        vibevault mcp install --client all
        vibevault skill install
        vibevault cursor prepare
        vibevault browser install --browser chrome --extension-id nfeigikipagiccmhlolgfbeienkckbpc
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/vibevault --version")
  end
end
