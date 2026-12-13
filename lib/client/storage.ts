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
    store.setItem(key, JSON.stringify(value));
    return store.getItem(key) !== null;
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
  const list = read<SavedPass[]>(PASSES_KEY, store);
  return Array.isArray(list) ? list.filter((p) => p && typeof p.vendorLink === "string") : [];
}

/** Newest first, the same pass is never stored twice, and the list is capped. */
export function savePass(pass: SavedPass, store?: Store | null): boolean {
  const others = readPasses(store).filter((p) => p.vendorLink !== pass.vendorLink);
  return write(PASSES_KEY, [pass, ...others].slice(0, MAX_PASSES), store);
}
