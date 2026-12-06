#!/bin/sh
set -eu
mobile=apps/VibeVaultMobile
swift run --package-path "$mobile/Interop" --jobs 2 VibeVaultMobileInterop --generate "$mobile/tests/fixtures/native-v2.vvsync"
mkdir -p build/mobile-interop
docker run --rm --cpus=2 --memory=512m --network=none \
  -v "$PWD:/work" -w /work node:24-alpine sh -c '
    cd apps/VibeVaultMobile
    npm run check
    node --test tests/*.test.mjs
    node scripts/mobile-interop-export.mjs tests/fixtures/native-v2.vvsync ../../build/mobile-interop/mobile-export.vvsync
  '
swift run --package-path "$mobile/Interop" --jobs 2 VibeVaultMobileInterop --verify build/mobile-interop/mobile-export.vvsync
