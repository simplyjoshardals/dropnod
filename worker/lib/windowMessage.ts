// What to say when a requested time is not acceptable (the two answers of `checkWindowStart`).
// Shared by creating a pass and asking for a new time, so both say the same thing.
export const WINDOW_MESSAGE = {
  ENDED: "That time has already passed. Pick a later time.",
  TOO_FAR: "Pick a day within the next 14 days.",
} as const;
