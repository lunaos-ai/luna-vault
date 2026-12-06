// Only authenticated ciphertext is persisted. Keys and decrypted records stay in memory.
import { parseEnvelope } from './vault-crypto.mjs';

export class EncryptedStorage {
  constructor(factory = globalThis.indexedDB) { this.factory = factory; }
  async open() {
    if (!this.factory) throw new Error('Private storage is unavailable in this browser.');
    return new Promise((resolve, reject) => {
      const request = this.factory.open('vibevault-mobile-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('encrypted');
      request.onerror = () => reject(new Error('Unable to open private storage. Your saved vault has not been changed.'));
      request.onblocked = () => reject(new Error('Close other VibeVault tabs and try again.'));
      request.onsuccess = () => resolve(request.result);
    });
  }
  async transaction(mode, action) {
    const database = await this.open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction('encrypted', mode);
        const request = action(transaction.objectStore('encrypted'));
        transaction.oncomplete = () => resolve(request.result ?? null);
        transaction.onabort = transaction.onerror = () => reject(new Error('The encrypted copy could not be saved. Free storage and try again.'));
      });
    } finally { database.close(); }
  }
  load() { return this.transaction('readonly', store => store.get('vault')); }
  async save(text, expectedText) {
    parseEnvelope(text);
    const database = await this.open();
    try {
      await new Promise((resolve, reject) => {
        let conflict = false;
        const transaction = database.transaction('encrypted', 'readwrite');
        const store = transaction.objectStore('encrypted');
        const request = store.get('vault');
        request.onsuccess = () => {
          if ((request.result ?? null) !== expectedText) { conflict = true; transaction.abort(); return; }
          store.put(text, 'vault');
        };
        transaction.oncomplete = () => resolve();
        transaction.onabort = transaction.onerror = () => reject(new Error(conflict
          ? 'The vault changed in another tab. Lock, unlock, and try again.'
          : 'The encrypted copy could not be saved. Free storage and try again.'));
      });
    } finally { database.close(); }
  }
}
