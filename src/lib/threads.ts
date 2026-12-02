import type { UIMessage } from "ai";

/**
 * Hybrid browser thread store:
 * - Full messages (including large images, PDFs, and long prompts) are saved
 *   to IndexedDB (`mortagi:idb`, hundreds of MBs/GBs quota) so uploads never
 *   hit localStorage's 5 MB limit.
 * - `localStorage` holds the thread index (`mortagi:threads`) and a lightweight
 *   sync cache (`mortagi:thread:<id>:messages`) with automatic QuotaExceededError
 *   recovery (strips oversized base64 data URLs from localStorage while keeping
 *   the full copy in IndexedDB).
 */

export interface StoredThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

const THREADS_KEY = "mortagi:threads";
const LEGACY_THREADS_KEY = "milky:threads";
const messagesKey = (threadId: string) => `mortagi:thread:${threadId}:messages`;
const legacyMessagesKey = (threadId: string) => `milky:thread:${threadId}:messages`;

const IDB_NAME = "mortagi:idb";
const IDB_STORE = "thread_messages";
const MAX_LOCALSTORAGE_BYTES = 1_500_000; // ~1.5 MB per-thread safety cap for localStorage

export const THREAD_ID_RE = /^[0-9a-zA-Z-]{8,64}$/;

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeThreads(threads: StoredThread[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THREADS_KEY, JSON.stringify(threads));
  } catch {
    // Ignore quota errors on metadata index write.
  }
}

function openThreadDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutMessages(threadId: string, messages: UIMessage[]): Promise<void> {
  const db = await openThreadDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(messages, threadId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbGetMessages(threadId: string): Promise<UIMessage[] | null> {
  const db = await openThreadDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(threadId);
      req.onsuccess = () => {
        db.close();
        resolve(Array.isArray(req.result) ? (req.result as UIMessage[]) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbDeleteMessages(threadId: string): Promise<void> {
  const db = await openThreadDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(threadId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Strips large inline base64 `data:` payloads when storing a compact mirror in
 * `localStorage` so 5 MB quota is never exceeded; the full payloads remain in IndexedDB.
 */
function compactMessagesForLocalStorage(messages: UIMessage[]): UIMessage[] {
  return messages.map((msg) => ({
    ...msg,
    parts: msg.parts.map((part) => {
      if (
        part.type === "file" &&
        typeof part.url === "string" &&
        part.url.startsWith("data:") &&
        part.url.length > 32_000
      ) {
        return {
          ...part,
          url: "",
        };
      }
      if (part.type === "text" && typeof part.text === "string" && part.text.length > 100_000) {
        return {
          ...part,
          text: part.text.slice(0, 100_000),
        };
      }
      return part;
    }),
  }));
}

function writeMessagesToLocalStorageSafely(threadId: string, messages: UIMessage[]) {
  if (typeof window === "undefined") return;
  const key = messagesKey(threadId);

  let serialized = JSON.stringify(messages);
  if (serialized.length > MAX_LOCALSTORAGE_BYTES) {
    serialized = JSON.stringify(compactMessagesForLocalStorage(messages));
  }

  try {
    window.localStorage.setItem(key, serialized);
    return;
  } catch {
    // QuotaExceededError: compact this thread and evict oldest cached localStorage threads.
  }

  const compactSerialized = JSON.stringify(compactMessagesForLocalStorage(messages));
  const oldestFirst = loadThreads()
    .filter((t) => t.id !== threadId)
    .sort((a, b) => a.updatedAt - b.updatedAt);

  for (const oldThread of oldestFirst) {
    window.localStorage.removeItem(messagesKey(oldThread.id));
    try {
      window.localStorage.setItem(key, compactSerialized);
      return;
    } catch {
      // Keep evicting older localStorage caches (IndexedDB still holds their full data).
    }
  }
}

/** Threads sorted by most recently updated. */
export function loadThreads(): StoredThread[] {
  const threads = readJson<StoredThread[]>(THREADS_KEY) ?? readJson<StoredThread[]>(LEGACY_THREADS_KEY) ?? [];
  return threads
    .filter((t) => t && typeof t.id === "string" && typeof t.updatedAt === "number")
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function loadThreadMessages(threadId: string): UIMessage[] {
  const raw = readJson<UIMessage[]>(messagesKey(threadId)) ?? readJson<UIMessage[]>(legacyMessagesKey(threadId)) ?? [];
  return raw
    .filter((m) => m && typeof m.id === "string" && Array.isArray(m.parts))
    .map((m) => ({ ...m, id: m.id }));
}

export async function loadThreadMessagesAsync(threadId: string): Promise<UIMessage[]> {
  const idbMessages = await idbGetMessages(threadId);
  if (idbMessages && idbMessages.length > 0) {
    return idbMessages
      .filter((m) => m && typeof m.id === "string" && Array.isArray(m.parts))
      .map((m) => ({ ...m, id: m.id }));
  }
  return loadThreadMessages(threadId);
}

export function createThread(title = "New chat"): StoredThread {
  const thread: StoredThread = {
    id: crypto.randomUUID(),
    title,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  writeThreads([thread, ...loadThreads()]);
  return thread;
}

/** Creates the thread record only if it does not exist yet (idempotent). */
export function ensureThread(threadId: string): StoredThread {
  const existing = loadThreads().find((t) => t.id === threadId);
  if (existing) return existing;
  const thread: StoredThread = {
    id: threadId,
    title: "New chat",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  writeThreads([thread, ...loadThreads()]);
  return thread;
}

export function saveThreadMessages(threadId: string, messages: UIMessage[]): StoredThread | null {
  if (typeof window === "undefined" || !THREAD_ID_RE.test(threadId)) return null;
  const stored = ensureThread(threadId);

  // Persist full messages (including large images, PDFs, and long prompts) to IndexedDB.
  void idbPutMessages(threadId, messages);
  // Write a quota-safe mirror to localStorage so sync reads never throw QuotaExceededError.
  writeMessagesToLocalStorageSafely(threadId, messages);

  const firstUserText = messages
    .filter((m) => m.role === "user")
    .flatMap((m) => m.parts.filter((p) => p.type === "text").map((p) => p.text))
    .find((text) => text.trim().length > 0);

  const updated: StoredThread = {
    ...stored,
    title: firstUserText ? firstUserText.trim().slice(0, 60) : stored.title,
    updatedAt: Date.now(),
  };
  writeThreads([updated, ...loadThreads().filter((t) => t.id !== threadId)]);
  return updated;
}

export function deleteThread(threadId: string) {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(messagesKey(threadId));
  void idbDeleteMessages(threadId);
  writeThreads(loadThreads().filter((t) => t.id !== threadId));
}

export function threadGroupLabel(timestamp: number): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  if (timestamp >= startOfToday) return "Today";
  if (timestamp >= startOfToday - dayMs) return "Yesterday";
  if (timestamp >= startOfToday - 7 * dayMs) return "Previous 7 days";
  if (timestamp >= startOfToday - 30 * dayMs) return "Previous 30 days";
  return "Older";
}
