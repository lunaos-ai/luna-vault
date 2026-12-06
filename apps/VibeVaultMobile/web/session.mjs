import { createVault, unlockEnvelope, parseEnvelope, sealSnapshot } from './vault-crypto.mjs';

const timestamp = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
export class VaultSession {
  constructor(storage, onLock = () => {}, cryptoAPI = { createVault, unlockEnvelope, sealSnapshot }) {
    this.storage = storage;
    this.onLock = onLock;
    this.cryptoAPI = cryptoAPI;
    this.generation = 0;
    this.snapshot = null;
    this.key = null;
    this.envelope = null;
    this.storedText = null;
    this.busy = false;
  }
  get unlocked() { return this.snapshot !== null && this.key !== null; }
  lock() {
    this.generation++;
    this.snapshot = null;
    this.key = null;
    this.envelope = null;
    this.storedText = null;
    this.busy = false;
    this.onLock();
  }
  current(generation) {
    if (this.generation !== generation) throw new Error('Vault locked. Unlock it to continue.');
  }
  async open(text, credential, method = 'passphrase', persist = false) {
    if (this.busy) throw new Error('Wait for the current operation to finish.');
    this.lock();
    const generation = this.generation;
    this.busy = true;
    try {
      const previousText = persist ? await this.storage.load() : text;
      this.current(generation);
      const result = await this.cryptoAPI.unlockEnvelope(text, credential, method);
      this.current(generation);
      if (persist) await this.storage.save(text, previousText);
      this.current(generation);
      this.snapshot = result.snapshot;
      this.key = result.key;
      this.envelope = result.envelope;
      this.storedText = text;
    } finally { if (this.generation === generation) this.busy = false; }
  }
  async create(passphrase, recoveryKey) {
    if (this.busy) throw new Error('Wait for the current operation to finish.');
    this.lock();
    const generation = this.generation;
    this.busy = true;
    try {
      if (await this.storage.load()) throw new Error('A vault already exists on this device. Unlock or import it.');
      this.current(generation);
      const result = await this.cryptoAPI.createVault(passphrase, recoveryKey);
      this.current(generation);
      await this.storage.save(result.text, null);
      this.current(generation);
      this.snapshot = result.snapshot;
      this.key = result.key;
      this.envelope = result.envelope;
      this.storedText = result.text;
    } finally { if (this.generation === generation) this.busy = false; }
  }
  async saveSecret({ name, value, notes }, existingName = null) {
    if (!this.unlocked) throw new Error('Unlock your vault first.');
    if (this.busy) throw new Error('Wait for the current save to finish.');
    name = name.trim();
    if (!name || name.length > 200 || !value || value.length > 100_000 || notes.length > 100_000)
      throw new Error('Enter a name and a value. Use a name under 200 characters.');
    const previous = this.snapshot.secrets.find(secret => secret.name === existingName);
    if (existingName !== null && (!previous || name !== existingName)) throw new Error('The original item could not be found.');
    if (existingName === null && this.snapshot.secrets.some(secret => secret.name === name)) throw new Error('An item with this name already exists. Choose another name.');
    const generation = this.generation;
    this.busy = true;
    try {
      const date = timestamp();
      const next = structuredClone(this.snapshot);
      const secret = { ...(previous ?? { createdAt: date, mcpAllowed: false, valueKind: 'text' }), name, value, notes, updatedAt: date };
      const index = next.secrets.findIndex(record => record.name === name);
      if (index < 0) next.secrets.push(secret); else next.secrets[index] = secret;
      // Preserve authenticator accounts, all existing history, and policy flags.
      next.revisions ??= [];
      next.revisions.push({ id: crypto.randomUUID().toUpperCase(), secret: { ...secret, hasTOTP: Boolean(secret.totpAuthURL) },
        capturedAt: date, action: previous ? 'updated' : 'created', sourceHost: 'VibeVault Mobile', isDeleted: false });
      next.version = 3;
      next.exportedAt = date;
      next.sourceHost = 'VibeVault Mobile';
      const text = await this.cryptoAPI.sealSnapshot(next, this.key, this.envelope);
      this.current(generation);
      await this.storage.save(text, this.storedText);
      this.current(generation);
      this.snapshot = next;
      this.envelope = parseEnvelope(text);
      this.storedText = text;
    } finally { if (this.generation === generation) this.busy = false; }
  }
}
