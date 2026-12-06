import test from 'node:test';
import assert from 'node:assert/strict';
import { createVault, unlockEnvelope, sealSnapshot } from '../web/vault-crypto.mjs';
import { VaultSession } from '../web/session.mjs';
const password = 'session synthetic passphrase';
const fixture = await createVault(password);
class MemoryStorage {
  constructor(text = fixture.text) { this.text = text; this.fail = false; }
  async load() { return this.text; }
  async save(text, expected) {
    if (this.fail) throw new Error('Storage full');
    if (this.text !== expected) throw new Error('Concurrent edit');
    this.text = text;
  }
}

test('lock while decryption is in progress cannot reopen or persist the vault', async () => {
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  const storage = new MemoryStorage();
  const session = new VaultSession(storage, () => {}, {
    unlockEnvelope: async () => { await wait; return fixture; }, createVault, sealSnapshot
  });
  const opening = session.open(fixture.text, password, 'passphrase', true);
  await Promise.resolve();
  session.lock();
  finish();
  await assert.rejects(opening, /locked/);
  assert.equal(session.key, null);
  assert.equal(session.snapshot, null);
  assert.equal(storage.text, fixture.text);
});

test('failed save leaves the prior encrypted copy and visible snapshot intact', async () => {
  const storage = new MemoryStorage();
  const session = new VaultSession(storage);
  await session.open(storage.text, password);
  storage.fail = true;
  await assert.rejects(session.saveSecret({ name: 'Password', value: 'synthetic-value', notes: '' }), /Storage full/);
  assert.equal(storage.text, fixture.text);
  assert.equal(session.snapshot.secrets.length, 0);
  assert.equal(session.busy, false);
});

test('new items default to no AI access, history is preserved, and ciphertext can be reopened', async () => {
  const storage = new MemoryStorage();
  const session = new VaultSession(storage);
  await session.open(storage.text, password);
  await session.saveSecret({ name: 'Mac backup admin', value: 'synthetic-value', notes: 'Username: shacbreak' });
  const saved = await unlockEnvelope(storage.text, password);
  assert.equal(saved.snapshot.secrets[0].mcpAllowed, false);
  assert.equal(saved.snapshot.revisions[0].action, 'created');
  assert.equal(saved.snapshot.revisions[0].secret.hasTOTP, false);
  assert.equal(storage.text.includes('synthetic-value'), false);
  session.lock();
  assert.equal(session.unlocked, false);
  assert.equal(session.storedText, null);
});

test('an existing mobile vault is never overwritten by Create', async () => {
  const storage = new MemoryStorage();
  const session = new VaultSession(storage);
  await assert.rejects(session.create(password), /already exists/);
  assert.equal(storage.text, fixture.text);
});

test('incorrect import credentials preserve the saved vault', async () => {
  const storage = new MemoryStorage();
  const session = new VaultSession(storage);
  await assert.rejects(session.open(fixture.text, 'incorrect password', 'passphrase', true));
  assert.equal(storage.text, fixture.text);
  assert.equal(session.unlocked, false);
});

test('a concurrent tab edit is rejected without overwriting the newer copy', async () => {
  const storage = new MemoryStorage();
  const a = new VaultSession(storage);
  const b = new VaultSession(storage);
  await a.open(storage.text, password);
  await b.open(storage.text, password);
  await a.saveSecret({ name: 'first tab', value: 'synthetic A', notes: '' });
  const newer = storage.text;
  await assert.rejects(b.saveSecret({ name: 'second tab', value: 'synthetic B', notes: '' }), /Concurrent edit/);
  assert.equal(storage.text, newer);
});

test('locking during encryption prevents persistence and clears the session', async () => {
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  const storage = new MemoryStorage();
  const session = new VaultSession(storage, () => {}, {
    unlockEnvelope, createVault, sealSnapshot: async (...args) => { await wait; return sealSnapshot(...args); }
  });
  await session.open(storage.text, password);
  const saving = session.saveSecret({ name: 'not saved', value: 'synthetic', notes: '' });
  session.lock(); finish();
  await assert.rejects(saving, /locked/);
  assert.equal(storage.text, fixture.text);
  assert.equal(session.key, null);
});
