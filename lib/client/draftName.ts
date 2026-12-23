// The customer's name typed on the landing page, carried to /new in this tab only.
// It stays on the device and never goes in the address, where it could be logged or shared.
// Every call is wrapped: a browser that blocks storage simply starts /new with an empty box.
export const DRAFT_NAME_KEY = "dropnod:draft-name";

export function readDraftName(): string {
  try {
    return sessionStorage.getItem(DRAFT_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** An empty name removes what was saved. */
export function saveDraftName(name: string): void {
  try {
    if (name.trim()) sessionStorage.setItem(DRAFT_NAME_KEY, name);
    else sessionStorage.removeItem(DRAFT_NAME_KEY);
  } catch {
    // Carrying the name over is a convenience, so there is nothing to tell the person.
  }
}

export const clearDraftName = () => saveDraftName("");
