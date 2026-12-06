import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCipheriv, pbkdf2Sync, hkdfSync } from 'node:crypto';
import { createVault, unlockEnvelope, sealSnapshot, parseEnvelope, canonicalRecoveryKey, generateRecoveryKey } from '../web/vault-crypto.mjs';

export const passphrase = 'fixture only — long passphrase';
export const recoveryKey = 'VV-RK1-0123-4567-89AB-CDEF-0123-4567-89AB-CDEF-0123-4567-89AB-CDEF-0123-4567-89AB-CDEF';
const fixture = await createVault(passphrase, recoveryKey);

test('new encrypted vault opens through password and independent recovery wrapping', async () => {
  const passwordResult = await unlockEnvelope(fixture.text, passphrase);
  const recoveryResult = await unlockEnvelope(fixture.text, recoveryKey, 'recovery');
  assert.deepEqual(passwordResult.snapshot, recoveryResult.snapshot);
  assert.equal(passwordResult.key.extractable, false);
  assert.equal(passwordResult.snapshot.version, 3);
  assert.equal(JSON.stringify(fixture.envelope).includes(passphrase), false);
  assert.equal(JSON.stringify(fixture.envelope).includes(recoveryKey), false);
});

test('wrong credentials and modified ciphertext fail closed', async () => {
  await assert.rejects(unlockEnvelope(fixture.text, 'wrong passphrase entirely'));
  await assert.rejects(unlockEnvelope(fixture.text, generateRecoveryKey(), 'recovery'));
  const changed = JSON.parse(fixture.text);
  const ciphertext = Buffer.from(changed.ciphertext, 'base64'); ciphertext[0] ^= 1;
  changed.ciphertext = ciphertext.toString('base64');
  await assert.rejects(unlockEnvelope(JSON.stringify(changed), passphrase));
});

test('malformed, downgraded, excessively costly, and future envelopes are rejected before derivation', () => {
  for (const update of [{ version: 3 }, { kdfIterations: 1 }, { kdfIterations: 10_000_001 },
    { kdfIterations: 600000.1 }, { cipher: 'aes-128-gcm' }, { kdf: 'hkdf-sha256' },
    { salt: 'bad' }, { nonce: Buffer.alloc(8).toString('base64') }, { tag: '' },
    { passphraseWrappedKey: Buffer.alloc(16).toString('base64') }, { recoveryKdf: 'none' }]) {
    assert.throws(() => parseEnvelope(JSON.stringify({ ...fixture.envelope, ...update })));
  }
  assert.throws(() => parseEnvelope('null'));
  assert.throws(() => parseEnvelope('{}'));
  assert.throws(() => parseEnvelope('x'.repeat(16 * 1024 * 1024 + 1)));
});

test('encrypted saves use fresh nonces and retain recovery wrapping', async () => {
  const next = structuredClone(fixture.snapshot);
  next.secrets.push({ name: 'Test FileVault key', value: 'synthetic-test-value', updatedAt: '2026-12-06T12:00:00Z', notes: 'שלום café' });
  const a = await sealSnapshot(next, fixture.key, fixture.envelope);
  const b = await sealSnapshot(next, fixture.key, fixture.envelope);
  assert.notEqual(JSON.parse(a).nonce, JSON.parse(b).nonce);
  assert.equal(a.includes('synthetic-test-value'), false);
  assert.equal(a.includes('Test FileVault key'), false);
  assert.deepEqual((await unlockEnvelope(a, recoveryKey, 'recovery')).snapshot, next);
});

test('legacy v1 data uses the original native KDF context without key wrapping', async () => {
  const salt = Buffer.alloc(32, 9);
  const stretched = pbkdf2Sync(passphrase, salt, 600_000, 32, 'sha256');
  const key = hkdfSync('sha256', stretched, salt, 'vibevault-cloud-sync-v1', 32);
  const nonce = Buffer.alloc(12, 5);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const snapshot = { version: 1, exportedAt: '2026-01-01T00:00:00Z', sourceHost: 'legacy fixture', secrets: [] };
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(snapshot)), cipher.final()]);
  const envelope = { version: 1, createdAt: snapshot.exportedAt, sourceHost: snapshot.sourceHost,
    kdf: 'pbkdf2-sha256+hkdf-sha256', kdfIterations: 600000, cipher: 'aes-256-gcm',
    salt: salt.toString('base64'), nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
  assert.deepEqual((await unlockEnvelope(JSON.stringify(envelope), passphrase)).snapshot, snapshot);
});

test('recovery key canonicalization accepts native formatting and rejects FileVault keys', () => {
  assert.equal(canonicalRecoveryKey(recoveryKey.toLowerCase().replaceAll('-', ' ')), recoveryKey);
  assert.equal(canonicalRecoveryKey(recoveryKey.slice(7).replaceAll('-', '')), recoveryKey);
  assert.throws(() => canonicalRecoveryKey('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF'), /FileVault/);
  assert.notEqual(generateRecoveryKey(), generateRecoveryKey());
});

test('malformed snapshot is not re-encrypted', async () => {
  await assert.rejects(sealSnapshot({ ...fixture.snapshot, version: 4 }, fixture.key, fixture.envelope));
  await assert.rejects(sealSnapshot({ ...fixture.snapshot, secrets: [{ name: 'x', value: 1 }] }, fixture.key, fixture.envelope));
  const record = { name: 'x', value: 'x', updatedAt: '2026-01-01T00:00:00Z' };
  await assert.rejects(sealSnapshot({ ...fixture.snapshot, secrets: [record, record] }, fixture.key, fixture.envelope));
});

test('actual Swift VaultCore export decrypts with both credentials, preserving standalone authenticators', async () => {
  const text = await readFile(new URL('./fixtures/native-v2.vvsync', import.meta.url), 'utf8');
  const first = await unlockEnvelope(text, passphrase);
  const second = await unlockEnvelope(text, recoveryKey, 'recovery');
  assert.deepEqual(first.snapshot, second.snapshot);
  assert.equal(first.snapshot.secrets[0].value, 'synthetic-value-never-a-real-secret');
  assert.equal(first.snapshot.secrets[0].notes, 'Unicode compatibility: שלום • café');
  assert.equal(first.snapshot.authenticatorAccounts.length, 1);
});
