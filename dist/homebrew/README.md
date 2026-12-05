# Homebrew tap publish

## Formula path (this repo)

`dist/homebrew/vibevault.rb`

## Publish to `finsavvyai/homebrew-tap`

```bash
# After tagging v0.2.3 and uploading the source archive:
SHA=$(curl -fsSL https://github.com/lunaos-ai/luna-vault/archive/refs/tags/v0.2.3.tar.gz | shasum -a 256 | awk '{print $1}')
# Put that SHA into dist/homebrew/vibevault.rb, then:

gh repo clone finsavvyai/homebrew-tap /tmp/homebrew-tap
cp dist/homebrew/vibevault.rb /tmp/homebrew-tap/Formula/vibevault.rb
cd /tmp/homebrew-tap
git checkout -b vibevault-0.2.3
git add Formula/vibevault.rb
git commit -m "vibevault 0.2.3"
git push -u origin HEAD
gh pr create --title "vibevault 0.2.3" --body "Bump Vibe Vault to 0.2.3 (Cloud Sync import + iCloud detection)."
```

## Local test

```bash
brew install --HEAD --formula ./dist/homebrew/vibevault.rb
vibevault --version
```

Until the public tap is updated, the other Mac can install:

```bash
brew tap finsavvyai/tap
brew uninstall vibevault || true
brew install --HEAD vibevault
```
