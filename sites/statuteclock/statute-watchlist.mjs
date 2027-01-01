import { calculateStatutoryDeadline } from "./statute-clock.mjs";

const STORAGE_KEY = "rightsmesh_statuteclock_watchlist_v1";
const MAX_ITEMS = 12;

let memoryItems = [];
let sessionOnly = false;
const listeners = new Set();

function readStorage() {
  if (sessionOnly) return memoryItems;
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      const raw = globalThis.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return [];
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter(item => item && typeof item === "object");
        throw new Error("Unrecognized comparison list");
      }
    }
  } catch {
    sessionOnly = true;
  }
  return memoryItems;
}

function writeStorage(items, requirePersistent = false) {
  try {
    if (!globalThis.localStorage) sessionOnly = true;
    if (!sessionOnly) globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    sessionOnly = true;
  }
  if (sessionOnly && requirePersistent) return false;
  memoryItems = items;
  for (const fn of listeners) {
    try { fn(items); } catch { /* ignore listener errors */ }
  }
  return true;
}

export function onWatchlistChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getDeadlineWatchlist() {
  const items = readStorage().map(item => ({ ...item }));
  return { ok: true, data: { count: items.length, items } };
}

export function saveDeadlineWatch(args = {}, { requirePersistent = false } = {}) {
  const calc = calculateStatutoryDeadline(args);
  if (!calc.ok) return { ok: false, reason: calc.reason };
  if (!calc.data || !calc.data.dueDate) {
    return { ok: false, reason: "no_verified_due_date_to_save" };
  }
  const entry = {
    id: `${args.jurisdiction}:${args.right}:${args.receivedAt}:${calc.data.dueDate}`,
    jurisdiction: args.jurisdiction,
    right: args.right,
    receivedAt: String(args.receivedAt),
    dueDate: calc.data.dueDate,
    dueAt: calc.data.dueAt ?? null,
    sourceId: calc.data.sourceId
  };
  const current = readStorage().filter(item => item.id !== entry.id);
  if (current.length >= MAX_ITEMS) return { ok: false, reason: "comparison_list_full" };
  const next = [entry, ...current];
  if (!writeStorage(next, requirePersistent)) return { ok: false, reason: "storage_unavailable" };
  return { ok: true, data: { sessionOnly, saved: { ...entry }, count: next.length, items: next.map(item => ({ ...item })) } };
}

export function clearDeadlineWatch(args = {}) {
  if (args && Object.keys(args).length > 0) {
    return { ok: false, reason: "unexpected_arguments" };
  }
  try { globalThis.localStorage?.removeItem(STORAGE_KEY); }
  catch { return { ok: false, reason: "storage_clear_failed" }; }
  writeStorage([]);
  return { ok: true, data: { count: 0, items: [] } };
}
