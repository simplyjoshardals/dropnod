// localStorage is a convenience, never the record: it can be blocked, full, or cleared.
// Every call is wrapped so a blocked browser shows a notice instead of crashing.
export const VENDOR_KEY = "dropnod:vendor";
export const PASSES_KEY = "dropnod:passes";
const MAX_PASSES = 50;

export interface VendorDetails {
  name: string;
  phone: string;
}

/** A pass this device created. `vendorLink` is the private path, so treat it like a password. */
export interface SavedPass {
  vendorLink: string;
  buyerName: string;
  item: string;
  windowStart: number;
  createdAt: number;
}

type Store = Pick<Storage, "getItem" | "setItem">;

/** `/v/#` and a token. Anything else (another site, `javascript:`) must never become a link on screen. */
const VENDOR_LINK = /^\/v\/#[A-Za-z0-9._-]+$/;

/** What is stored may be old, damaged or edited by hand, so every field is checked. */
function isSavedPass(value: unknown): value is SavedPass {
  if (typeof value !== "object" || value === null) return false;
  const pass = value as Partial<Record<keyof SavedPass, unknown>>;
  return (
    typeof pass.vendorLink === "string" &&
    VENDOR_LINK.test(pass.vendorLink) &&
    typeof pass.buyerName === "string" &&
    typeof pass.item === "string" &&
    Number.isFinite(pass.windowStart) &&
    Number.isFinite(pass.createdAt)
  );
}

function defaultStore(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // some browsers throw just for touching localStorage
  }
}

function read<T>(key: string, store: Store | null = defaultStore()): T | null {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** true if it was saved. */
function write(key: string, value: unknown, store: Store | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    const raw = JSON.stringify(value);
    store.setItem(key, raw);
    return store.getItem(key) === raw; // an older value left behind is not a save
  } catch {
    return false;
  }
}

/** The raw saved text, for useSyncExternalStore (it needs a value that compares equal between reads). */
export function vendorSnapshot(store: Store | null = defaultStore()): string | null {
  try {
    return store?.getItem(VENDOR_KEY) ?? null;
  } catch {
    return null;
  }
}

export function parseVendor(raw: string | null): VendorDetails | null {
  try {
    const v = raw ? (JSON.parse(raw) as VendorDetails) : null;
    return v && typeof v.name === "string" && typeof v.phone === "string" ? v : null;
  } catch {
    return null;
  }
}

export function readVendor(store?: Store | null): VendorDetails | null {
  const v = read<VendorDetails>(VENDOR_KEY, store);
  return v && typeof v.name === "string" && typeof v.phone === "string" ? v : null;
}

export function saveVendor(details: VendorDetails, store?: Store | null): boolean {
  return write(VENDOR_KEY, details, store);
}

export function readPasses(store?: Store | null): SavedPass[] {
  const list = read<unknown>(PASSES_KEY, store);
  return Array.isArray(list) ? list.filter(isSavedPass) : [];
}

/** Like readPasses, but null when storage cannot be read, so "blocked" is not shown as "no passes". */
export function loadPasses(store: Store | null = defaultStore()): SavedPass[] | null {
  try {
    if (!store) return null;
    store.getItem(PASSES_KEY); // readPasses hides a blocked read as an empty list, so ask first
  } catch {
    return null;
  }
  return readPasses(store);
}

/** Newest first, the same pass is never stored twice, and the list is capped. */
export function savePass(pass: SavedPass, store?: Store | null): boolean {
  const others = readPasses(store).filter((p) => p.vendorLink !== pass.vendorLink);
  return write(PASSES_KEY, [pass, ...others].slice(0, MAX_PASSES), store);
}

/** "failed": storage could not be read or written, so the pass may still be saved. */
export type RemoveResult = "removed" | "not-saved" | "failed";

export function removePass(vendorLink: string, store: Store | null = defaultStore()): RemoveResult {
  const list = loadPasses(store);
  if (!store || !list) return "failed";
  const rest = list.filter((p) => p.vendorLink !== vendorLink);
  if (rest.length === list.length) return "not-saved";
  return write(PASSES_KEY, rest, store) ? "removed" : "failed";
}
