type Attachment = { id: string; name: string; group: string; type: string; modified: number };
type Catalog = { owner: string; secret: number[]; entries: Attachment[] };
type Encrypted = { iv: Uint8Array<ArrayBuffer>; cipher: ArrayBuffer };
const prefix = 'miriondon-ai-files:';
const catalogs = new Map<string, Catalog>();
const memory = new Map<string, File>();
const releases = new Map<string, () => void>();

// 원본은 탭 메모리에서만 사용한다. IndexedDB에는 매 파일마다 다른 IV로 암호화한 값만 둔다.
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('miriondon-chat-attachments', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('files', mode);
      const request = run(tx.objectStore('files'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
const removeFile = (id: string) => withStore('readwrite', (store) => store.delete(id)).catch(() => undefined);

async function collectOrphans() {
  if (!navigator.locks) return;
  const keys = await withStore('readonly', (store) => store.getAllKeys());
  for (const key of keys) {
    if (typeof key !== 'string') continue;
    const [owner, created] = key.split(':');
    if (!owner || ownership.has(owner) || Date.now() - Number(created) < 3600000) continue;
    await navigator.locks.request(prefix + owner, { ifAvailable: true }, async (lock) => {
      if (lock) await removeFile(key);
    });
  }
}

function getCatalog(ledger: string) {
  const cached = catalogs.get(ledger);
  if (cached) return cached;
  let catalog: Catalog | undefined;
  try {
    const raw = sessionStorage.getItem(prefix + ledger);
    if (raw) catalog = JSON.parse(raw) as Catalog;
  } catch {
    /* 일시 저장을 사용할 수 없으면 현재 페이지에서만 보관한다. */
  }
  catalog ??= { owner: crypto.randomUUID(), secret: Array.from(crypto.getRandomValues(new Uint8Array(32))), entries: [] };
  catalogs.set(ledger, catalog);
  return catalog;
}

// 복제한 탭이 원래 탭의 세션 키를 물려받아도 파일을 열지 못하게 한다.
const ownership = new Map<string, Promise<boolean>>();
export function openChatFiles(ledger: string) {
  const catalog = getCatalog(ledger);
  if (!navigator.locks) return Promise.resolve(true);
  const existing = ownership.get(catalog.owner);
  if (existing) return existing;
  const ready = new Promise<boolean>((resolve) => {
    void navigator.locks
      .request(prefix + catalog.owner, { ifAvailable: true }, async (lock) => {
        if (catalogs.get(ledger) !== catalog) {
          resolve(false);
          return;
        }
        if (!lock) {
          catalogs.delete(ledger);
          ownership.delete(catalog.owner);
          sessionStorage.removeItem(prefix + ledger);
          resolve(false);
          return;
        }
        await new Promise<void>((release) => {
          releases.set(catalog.owner, release);
          resolve(true);
        });
      })
      .catch(() => resolve(false));
  });
  ownership.set(catalog.owner, ready);
  void collectOrphans().catch(() => undefined);
  return ready;
}

export function chatFiles(ledger: string) {
  return getCatalog(ledger).entries;
}
const importKey = (catalog: Catalog) => crypto.subtle.importKey('raw', new Uint8Array(catalog.secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
const algorithm = (ledger: string, id: string, iv: Uint8Array<ArrayBuffer>) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(ledger + ':' + id) });

export async function rememberChatFiles(ledger: string, group: string, files: File[]) {
  if (!(await openChatFiles(ledger))) throw new Error('session');
  const catalog = getCatalog(ledger);
  const ids = await Promise.all(
    files.map(async (file) => {
      const known = catalog.entries.find((entry) => memory.get(entry.id) === file);
      if (known) return known.id;
      const id = [catalog.owner, Date.now(), crypto.randomUUID()].join(':');
      catalog.entries.push({ id, group, name: file.name, type: file.type, modified: file.lastModified });
      memory.set(id, file);
      try {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt(algorithm(ledger, id, iv), await importKey(catalog), await file.arrayBuffer());
        if (catalogs.get(ledger) === catalog) await withStore('readwrite', (store) => store.put({ iv, cipher }, id));
        if (catalogs.get(ledger) !== catalog) await removeFile(id);
      } catch {
        /* 저장소 한도 초과 시에도 메모리의 파일로 전송한다. */
      }
      return id;
    })
  );
  if (catalogs.get(ledger) !== catalog) throw new Error('session');
  try {
    sessionStorage.setItem(prefix + ledger, JSON.stringify(catalog));
  } catch {
    /* 메모리로 계속 사용한다. */
  }
  return ids;
}

export async function restoreChatFile(ledger: string, id: string) {
  const catalog = getCatalog(ledger);
  const entry = catalog.entries.find((item) => item.id === id);
  if (!entry || !(await openChatFiles(ledger))) return;
  const cached = memory.get(id);
  if (cached) return cached;
  try {
    const encrypted = await withStore<Encrypted | undefined>('readonly', (store) => store.get(id));
    if (!encrypted) return;
    const bytes = await crypto.subtle.decrypt(algorithm(ledger, id, encrypted.iv), await importKey(catalog), encrypted.cipher);
    if (catalogs.get(ledger) !== catalog) return;
    const file = new File([bytes], entry.name, { type: entry.type, lastModified: entry.modified });
    memory.set(id, file);
    return file;
  } catch {
    return;
  }
}

export function clearChatFiles(ledgerId?: string) {
  for (const [ledger, catalog] of catalogs) {
    if (ledgerId && ledgerId !== ledger) continue;
    const release = releases.get(catalog.owner);
    for (const entry of catalog.entries) {
      memory.delete(entry.id);
      if (release || !navigator.locks) void removeFile(entry.id);
    }
    catalog.secret.fill(0);
    release?.();
    releases.delete(catalog.owner);
    ownership.delete(catalog.owner);
    catalogs.delete(ledger);
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key && (ledgerId ? key === prefix + ledgerId : key.startsWith(prefix))) sessionStorage.removeItem(key);
    }
  } catch {
    /* 메모리의 키는 이미 지웠다. */
  }
}
