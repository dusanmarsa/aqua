// Saved aquariums in IndexedDB, small preferences in LocalStorage.
import type { SavedAquarium } from './presets';

export interface SlotInfo { id: string; name: string; savedAt: number; litres: number; animals: number; plants: number }
interface Row { id: string; info: SlotInfo; data: SavedAquarium }

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (db ??= new Promise((ok, fail) => {
    const r = indexedDB.open('aqua', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tanks', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { db = null; fail(r.error); };
  }));
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await open()).transaction('tanks', mode), q = f(t.objectStore('tanks'));
  return new Promise((ok, fail) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => fail(t.error); });
}

export const saveSlot = (info: SlotInfo, data: SavedAquarium) => run('readwrite', (s) => s.put({ id: info.id, info, data } satisfies Row));
export const loadSlot = async (id: string): Promise<SavedAquarium | null> => { const r = (await run('readonly', (s) => s.get(id))) as Row | undefined; return r?.data.version === 1 ? r.data : null; };
export const deleteSlot = (id: string) => run('readwrite', (s) => s.delete(id));
export const listSlots = async (): Promise<SlotInfo[]> => ((await run('readonly', (s) => s.getAll())) as Row[]).map((r) => r.info).sort((a, b) => b.savedAt - a.savedAt);

export function pref<T>(key: string, fallback: T): T { try { const v = localStorage.getItem(`aqua.${key}`); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; } }
export function setPref(key: string, v: unknown) { try { localStorage.setItem(`aqua.${key}`, JSON.stringify(v)); } catch { /* Private windows may refuse storage. */ } }
