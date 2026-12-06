// Wire-compatible with VaultCore/Sync/CloudSync*.swift. No network or storage.
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
export const ITERATIONS = 600_000;
const KDF = 'pbkdf2-sha256+hkdf-sha256';
const CIPHER = 'aes-256-gcm';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const utf8 = value => encoder.encode(value);
const random = size => crypto.getRandomValues(new Uint8Array(size));
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = () => { throw new Error('This is not a supported VibeVault encrypted backup.'); };

export function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

function fromBase64(value, length) {
  if (typeof value !== 'string' || value.length > MAX_BACKUP_BYTES * 2 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) fail();
  const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
  if ((length !== undefined && bytes.length !== length) || bytes.length > MAX_BACKUP_BYTES) fail();
  return bytes;
}

function validateBox(envelope, prefix = '') {
  const names = prefix ? [`${prefix}Nonce`, `${prefix}Tag`, `${prefix}WrappedKey`] : ['nonce', 'tag', 'ciphertext'];
  fromBase64(envelope[names[0]], 12);
  fromBase64(envelope[names[1]], 16);
  fromBase64(envelope[names[2]], prefix ? 32 : undefined);
}

export function parseEnvelope(text) {
  if (typeof text !== 'string' || utf8(text).length > MAX_BACKUP_BYTES) fail();
  let value;
  try { value = JSON.parse(text); } catch { fail(); }
  if (!object(value) || ![1, 2].includes(value.version) || value.kdf !== KDF || value.cipher !== CIPHER ||
      !Number.isSafeInteger(value.kdfIterations) || value.kdfIterations < ITERATIONS || value.kdfIterations > 10_000_000) fail();
  fromBase64(value.salt, 32);
  validateBox(value);
  if (value.version === 2) validateBox(value, 'passphrase');
  if (value.recoveryWrappedKey != null) {
    if (value.version !== 2 || value.recoveryKdf !== 'hkdf-sha256') fail();
    fromBase64(value.recoverySalt, 32);
    validateBox(value, 'recovery');
  }
  return value;
}

export function validateSnapshot(value) {
  if (!object(value) || ![1, 2, 3].includes(value.version) || !Array.isArray(value.secrets) ||
      value.secrets.length > 50_000 || typeof value.sourceHost !== 'string' ||
      typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt))) fail();
  const names = new Set();
  for (const secret of value.secrets) {
    if (!object(secret) || typeof secret.name !== 'string' || !secret.name.trim() ||
        typeof secret.value !== 'string' || names.has(secret.name) ||
        typeof secret.updatedAt !== 'string' || !Number.isFinite(Date.parse(secret.updatedAt)) ||
        (secret.notes != null && typeof secret.notes !== 'string')) fail();
    names.add(secret.name);
  }
  for (const field of ['revisions', 'authenticatorAccounts', 'authenticatorRevisions']) {
    if (value[field] !== undefined && !Array.isArray(value[field])) fail();
  }
  return value;
}

async function aesKey(bytes) {
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function hkdf(bytes, salt, info) {
  const material = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8(info) },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function passphraseKey(passphrase, envelope) {
  if (typeof passphrase !== 'string' || utf8(passphrase).length > 4096) fail();
  const password = utf8(passphrase);
  const salt = fromBase64(envelope.salt, 32);
  const material = await crypto.subtle.importKey('raw', password, 'PBKDF2', false, ['deriveBits']);
  password.fill(0);
  const stretched = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt, iterations: envelope.kdfIterations
  }, material, 256));
  try { return await hkdf(stretched, salt, `vibevault-cloud-sync-v${envelope.version}`); }
  finally { stretched.fill(0); }
}

async function openBox(envelope, key, prefix = '') {
  const nonce = fromBase64(envelope[prefix ? `${prefix}Nonce` : 'nonce'], 12);
  const tag = fromBase64(envelope[prefix ? `${prefix}Tag` : 'tag'], 16);
  const ciphertext = fromBase64(envelope[prefix ? `${prefix}WrappedKey` : 'ciphertext']);
  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext); combined.set(tag, ciphertext.length);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, key, combined));
}

async function sealBox(bytes, key) {
  const nonce = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, key, bytes));
  return { nonce: toBase64(nonce), tag: toBase64(sealed.subarray(-16)), ciphertext: toBase64(sealed.subarray(0, -16)) };
}

export function canonicalRecoveryKey(value) {
  let compact = String(value).toUpperCase().replace(/[\s-]/g, '');
  if (compact.startsWith('VVRK1')) compact = compact.slice(5);
  if (!/^[0-9A-F]{64}$/.test(compact)) throw new Error('Enter a VibeVault recovery key beginning VV-RK1, not a Mac FileVault key.');
  return `VV-RK1-${compact.match(/.{4}/g).join('-')}`;
}

function recoveryBytes(value) {
  return Uint8Array.from(canonicalRecoveryKey(value).slice(7).replace(/-/g, '').match(/../g), hex => parseInt(hex, 16));
}

export function generateRecoveryKey() {
  const bytes = random(32);
  try { return canonicalRecoveryKey(Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')); }
  finally { bytes.fill(0); }
}

async function recoveryIdentifier(value) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(canonicalRecoveryKey(value))));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export async function unlockEnvelope(text, credential, method = 'passphrase') {
  const envelope = parseEnvelope(text);
  let key;
  if (!['passphrase', 'recovery'].includes(method)) fail();
  if (method === 'recovery') {
    if (!envelope.recoveryWrappedKey) throw new Error('This backup has no VibeVault recovery key. Use its backup passphrase.');
    const material = recoveryBytes(credential);
    let wrapKey;
    try { wrapKey = await hkdf(material, fromBase64(envelope.recoverySalt, 32), 'vibevault-cloud-recovery-v2'); }
    finally { material.fill(0); }
    try {
      const bytes = await openBox(envelope, wrapKey, 'recovery');
      try { key = await aesKey(bytes); } finally { bytes.fill(0); }
    } catch { throw new Error('The recovery key did not unlock this backup, or the backup is damaged.'); }
  } else {
    const wrapKey = await passphraseKey(credential, envelope);
    if (envelope.version === 1) key = wrapKey;
    else {
      try {
        const bytes = await openBox(envelope, wrapKey, 'passphrase');
        try { key = await aesKey(bytes); } finally { bytes.fill(0); }
      } catch { throw new Error('The passphrase did not unlock this backup, or the backup is damaged.'); }
    }
  }
  let plaintext;
  try {
    plaintext = await openBox(envelope, key);
    const snapshot = validateSnapshot(JSON.parse(decoder.decode(plaintext)));
    return { snapshot, key, envelope };
  } catch { throw new Error('Unable to open this backup. Check the credential and use a complete, supported backup.'); }
  finally { plaintext?.fill(0); }
}

export async function sealSnapshot(snapshot, key, previousEnvelope) {
  validateSnapshot(snapshot);
  const plaintext = utf8(JSON.stringify(snapshot));
  if (plaintext.length > MAX_BACKUP_BYTES / 2) throw new Error('This vault is too large for the mobile app.');
  let box;
  try { box = await sealBox(plaintext, key); } finally { plaintext.fill(0); }
  const envelope = { ...previousEnvelope, ...box, createdAt: now(), sourceHost: snapshot.sourceHost };
  const text = JSON.stringify(envelope);
  parseEnvelope(text);
  return text;
}

export async function createVault(passphrase, recoveryKey) {
  if (typeof passphrase !== 'string' || [...passphrase].length < 16 || utf8(passphrase).length > 4096)
    throw new Error('Use a backup passphrase of at least 16 characters.');
  const snapshot = { version: 3, exportedAt: now(), sourceHost: 'VibeVault Mobile', secrets: [],
    revisions: [], authenticatorAccounts: [], authenticatorRevisions: [] };
  const envelope = { version: 2, createdAt: now(), sourceHost: snapshot.sourceHost,
    kdf: KDF, kdfIterations: ITERATIONS, cipher: CIPHER, salt: toBase64(random(32)) };
  const wrapKey = await passphraseKey(passphrase, envelope);
  const bytes = random(32);
  try {
    const key = await aesKey(bytes);
    const wrap = await sealBox(bytes, wrapKey);
    Object.assign(envelope, { passphraseNonce: wrap.nonce, passphraseTag: wrap.tag, passphraseWrappedKey: wrap.ciphertext });
    if (recoveryKey) {
      const material = recoveryBytes(recoveryKey);
      const salt = random(32);
      let recoveryWrap;
      try { recoveryWrap = await sealBox(bytes, await hkdf(material, salt, 'vibevault-cloud-recovery-v2')); }
      finally { material.fill(0); }
      Object.assign(envelope, { recoveryKdf: 'hkdf-sha256', recoverySalt: toBase64(salt),
        recoveryNonce: recoveryWrap.nonce, recoveryTag: recoveryWrap.tag, recoveryWrappedKey: recoveryWrap.ciphertext,
        recoveryKeyID: await recoveryIdentifier(recoveryKey), recoveryProtectedAt: now() });
    }
    const text = await sealSnapshot(snapshot, key, envelope);
    return { snapshot, key, envelope: parseEnvelope(text), text };
  } finally { bytes.fill(0); }
}
