import { MAX_BACKUP_BYTES, parseEnvelope, generateRecoveryKey } from './vault-crypto.mjs';
import { EncryptedStorage } from './storage.mjs';
import { VaultSession } from './session.mjs';

const $ = id => document.getElementById(id);
const storage = new EncryptedStorage();
let hasVault = false;
let selectedName = null;
let editingName = null;
let pendingCreation = null;
let importRaw = null;
let lastActivity = Date.now();
let revealTimer = null;
const session = new VaultSession(storage, clearDecryptedUI);

function notice(text, error = false) {
  $('message').textContent = text;
  $('message').dataset.error = String(error);
  $('message').hidden = !text;
}

function show(view) {
  document.querySelectorAll('.view').forEach(element => { element.hidden = element.id !== `${view}-view`; });
  $('navigation').hidden = !session.unlocked;
  $('lock-button').hidden = !session.unlocked;
  document.querySelectorAll('#navigation button').forEach(button => {
    if (button.dataset.action === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function clearDecryptedUI() {
  clearTimeout(revealTimer);
  selectedName = null;
  editingName = null;
  pendingCreation = null;
  importRaw = null;
  document.querySelectorAll('form').forEach(form => form.reset());
  $('unlock-label').firstChild.textContent = 'Backup passphrase';
  $('items').replaceChildren();
  for (const id of ['detail-name', 'detail-value', 'detail-notes', 'detail-updated', 'new-recovery-key', 'item-count']) $(id).textContent = '';
  $('search').value = '';
  $('item-name').readOnly = false;
  notice('');
  show(hasVault ? 'unlock' : 'welcome');
}

async function run(action) {
  notice('');
  const buttons = Array.from(document.querySelectorAll('button[type=submit]'));
  buttons.forEach(button => { button.disabled = true; });
  try { await action(); }
  catch (error) { notice(error instanceof Error ? error.message : 'Unable to complete that action.', true); }
  finally { buttons.forEach(button => { button.disabled = false; }); }
}

function requireUnlocked() {
  if (!session.unlocked) throw new Error('Unlock your vault first.');
}

function renderItems() {
  requireUnlocked();
  const query = $('search').value.toLocaleLowerCase().trim();
  const all = session.snapshot.secrets;
  const items = all.filter(item => item.name.toLocaleLowerCase().includes(query)).sort((a, b) => a.name.localeCompare(b.name));
  $('item-count').textContent = `${all.length} ${all.length === 1 ? 'item' : 'items'}`;
  $('items').replaceChildren();
  for (const item of items) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'item-row';
    const monogram = document.createElement('span');
    monogram.className = 'item-monogram';
    monogram.textContent = Array.from(item.name)[0].toLocaleUpperCase();
    monogram.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'item-text';
    const name = document.createElement('strong');
    name.textContent = item.name;
    const caption = document.createElement('small');
    caption.textContent = /filevault|recovery.?key/i.test(item.name) ? 'Recovery key' : 'Saved item';
    text.append(name, caption);
    const chevron = document.createElement('span');
    chevron.className = 'chevron';
    chevron.textContent = '›';
    chevron.setAttribute('aria-hidden', 'true');
    button.append(monogram, text, chevron);
    // Capture only a name. Never attach decrypted values to DOM properties.
    const nameOnly = item.name;
    button.addEventListener('click', () => renderDetail(nameOnly));
    row.append(button);
    $('items').append(row);
  }
  $('empty-state').hidden = all.length !== 0;
  $('no-results').hidden = all.length === 0 || items.length !== 0;
}

function renderVault() {
  requireUnlocked();
  clearTimeout(revealTimer);
  $('detail-value').textContent = '';
  $('item-value').value = '';
  $('item-notes').value = '';
  selectedName = null;
  renderItems();
  show('vault');
}

function selected() {
  requireUnlocked();
  const item = session.snapshot.secrets.find(value => value.name === selectedName);
  if (!item) throw new Error('This item could not be found.');
  return item;
}

function conceal() {
  clearTimeout(revealTimer);
  $('detail-value').textContent = '••••••••••••••••';
  $('reveal-button').textContent = 'Reveal';
  $('reveal-button').setAttribute('aria-pressed', 'false');
}

function renderDetail(name) {
  if (!session.unlocked) return;
  selectedName = name;
  const item = selected();
  $('detail-name').textContent = item.name;
  $('detail-notes').textContent = item.notes || '';
  $('notes-section').hidden = !item.notes;
  $('detail-updated').textContent = `Updated ${new Date(item.updatedAt).toLocaleDateString()}`;
  conceal();
  show('detail');
}

function edit(name = null) {
  requireUnlocked();
  editingName = name;
  const item = name === null ? null : session.snapshot.secrets.find(value => value.name === name);
  $('edit-heading').textContent = item ? 'Edit item' : 'Add an item';
  $('item-name').value = item?.name ?? '';
  $('item-name').readOnly = Boolean(item);
  $('item-value').value = item?.value ?? '';
  $('item-notes').value = item?.notes ?? '';
  conceal();
  show('edit');
}

async function copy(text) {
  if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable. Reveal and copy the value manually.');
  await navigator.clipboard.writeText(text);
  notice('Copied to clipboard.');
}

function startImport() {
  session.lock();
  $('replace-warning').hidden = !hasVault;
  $('replace-confirm').required = hasVault;
  show('import');
}

document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
  notice('');
  switch (button.dataset.action) {
    case 'home': session.lock(); break;
    case 'vault': if (session.unlocked) renderVault(); break;
    case 'backup': if (session.unlocked) { conceal(); show('backup'); } break;
    case 'add': if (session.unlocked) edit(); break;
    case 'import': startImport(); break;
    case 'install': $('install-dialog').showModal(); break;
  }
}));
$('close-install').addEventListener('click', () => $('install-dialog').close());
$('lock-button').addEventListener('click', () => session.lock());
$('new-vault-button').addEventListener('click', () => { session.lock(); show('create'); });
$('search').addEventListener('input', renderItems);
$('unlock-method').addEventListener('change', () => {
  $('unlock-label').firstChild.textContent = $('unlock-method').value === 'recovery' ? 'VibeVault recovery key' : 'Backup passphrase';
  $('unlock-credential').value = '';
});

$('unlock-form').addEventListener('submit', event => {
  event.preventDefault();
  let credential = $('unlock-credential').value;
  const method = $('unlock-method').value;
  const generation = session.generation;
  $('unlock-credential').value = '';
  void run(async () => {
    try {
      const text = await storage.load();
      session.current(generation);
      if (!text) throw new Error('No saved vault was found. Import your encrypted backup.');
      await session.open(text, credential, method);
      lastActivity = Date.now();
      renderVault();
    } finally { credential = ''; }
  });
});

$('backup-file').addEventListener('change', () => {
  importRaw = null;
  const file = $('backup-file').files[0];
  if (!file) return;
  const generation = session.generation;
  void run(async () => {
    if (file.size > MAX_BACKUP_BYTES) throw new Error('Choose a VibeVault backup smaller than 16 MB.');
    const text = await file.text();
    session.current(generation);
    parseEnvelope(text);
    importRaw = text;
    notice('Encrypted backup selected. Enter its passphrase or VibeVault recovery key.');
  });
});

$('import-form').addEventListener('submit', event => {
  event.preventDefault();
  let credential = $('import-credential').value;
  const method = $('import-method').value;
  const text = importRaw;
  const replaceConfirmed = $('replace-confirm').checked;
  $('import-credential').value = '';
  void run(async () => {
    try {
      if (!text) throw new Error('Choose a supported encrypted backup first.');
      if (hasVault && !replaceConfirmed) throw new Error('Export changes from this phone and confirm replacement first.');
      await session.open(text, credential, method, true);
      hasVault = true;
      lastActivity = Date.now();
      renderVault();
      notice('Encrypted copy saved on this device.');
      void navigator.storage?.persist?.().catch(() => {});
    } finally { credential = ''; }
  });
});

$('create-form').addEventListener('submit', event => {
  event.preventDefault();
  const passphrase = $('new-passphrase').value;
  if (passphrase !== $('repeat-passphrase').value) { notice('The passphrases do not match.', true); return; }
  if ([...passphrase].length < 16) { notice('Use at least 16 characters.', true); return; }
  pendingCreation = { passphrase, recoveryKey: generateRecoveryKey() };
  $('new-passphrase').value = '';
  $('repeat-passphrase').value = '';
  $('new-recovery-key').textContent = pendingCreation.recoveryKey;
  notice('');
  show('recovery');
});
$('copy-recovery-key').addEventListener('click', () => { if (pendingCreation) void run(() => copy(pendingCreation.recoveryKey)); });
$('finish-create-form').addEventListener('submit', event => {
  event.preventDefault();
  const creation = pendingCreation;
  if (!creation || !$('saved-recovery-confirm').checked) return;
  pendingCreation = null;
  void run(async () => {
    try {
      await session.create(creation.passphrase, creation.recoveryKey);
      hasVault = true;
      lastActivity = Date.now();
      renderVault();
      notice('Vault created. Add your recovery details, then download an encrypted backup.');
      void navigator.storage?.persist?.().catch(() => {});
    } finally { creation.passphrase = ''; creation.recoveryKey = ''; }
  });
});

$('edit-form').addEventListener('submit', event => {
  event.preventDefault();
  const data = { name: $('item-name').value, value: $('item-value').value, notes: $('item-notes').value };
  const originalName = editingName;
  void run(async () => {
    try {
      await session.saveSecret(data, originalName);
      $('item-value').value = '';
      $('item-notes').value = '';
      renderDetail(data.name.trim());
      notice('Saved encrypted on this device. Export a backup to keep another copy.');
    } finally { data.value = ''; data.notes = ''; }
  });
});
$('reveal-button').addEventListener('click', () => {
  if (!session.unlocked) return;
  if ($('reveal-button').getAttribute('aria-pressed') === 'true') { conceal(); return; }
  $('detail-value').textContent = selected().value;
  $('reveal-button').textContent = 'Hide';
  $('reveal-button').setAttribute('aria-pressed', 'true');
  revealTimer = setTimeout(conceal, 30_000);
});
$('copy-value-button').addEventListener('click', () => { if (session.unlocked) void run(() => copy(selected().value)); });
$('edit-button').addEventListener('click', () => { if (session.unlocked) edit(selectedName); });
$('export-button').addEventListener('click', () => void run(async () => {
  requireUnlocked();
  const text = await storage.load();
  if (!text) throw new Error('No encrypted copy was found.');
  parseEnvelope(text);
  const blob = new Blob([text], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `vibevault-mobile-${new Date().toISOString().replace(/[:.]/g, '-')}.vvsync`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  notice('Backup download requested. Keep it with your other encrypted backups.');
}));

for (const event of ['pointerdown', 'keydown', 'input']) document.addEventListener(event, () => { lastActivity = Date.now(); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) session.lock(); });
window.addEventListener('pagehide', () => session.lock());
setInterval(() => { if ((session.unlocked || pendingCreation) && Date.now() - lastActivity >= 120_000) session.lock(); }, 1000);

async function boot() {
  if (!globalThis.isSecureContext || !crypto?.subtle) { show('welcome'); notice('Open VibeVault over HTTPS in a current browser to use encrypted storage.', true); document.querySelectorAll('main button').forEach(button => { button.disabled = true; }); return; }
  try {
    const text = await storage.load();
    hasVault = Boolean(text);
    show(hasVault ? 'unlock' : 'welcome');
  } catch (error) { show('welcome'); notice(error.message, true); }
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
      $('offline-status').textContent = 'Ready offline';
    } catch { $('offline-status').textContent = 'Offline setup unavailable'; }
  } else $('offline-status').textContent = 'Use a browser with offline support';
}
void boot();
