// T0.5 throwaway spike: turns the readings into plain text you can paste back.
export type SpikeReadings = {
  openedFrom?: string;
  userAgent?: string;
  referrer?: string;
  hashAtLoad?: string;
  hrefAfterReplace?: string;
  storageWrite?: string;
  storagePrevious?: string;
  gps?: string;
};

const LABELS: [keyof SpikeReadings, string][] = [
  ["openedFrom", "Opened from"],
  ["userAgent", "Browser"],
  ["referrer", "Referrer"],
  ["hashAtLoad", "Fragment at load"],
  ["hrefAfterReplace", "After hiding fragment"],
  ["storageWrite", "Save to storage"],
  ["storagePrevious", "Earlier save found"],
  ["gps", "GPS"],
];

export function formatReport(r: SpikeReadings): string {
  return LABELS.map(([key, label]) => `${label}: ${r[key] ?? "not tested"}`).join("\n");
}

export function describeGeoError(code: number): string {
  return code === 1 ? "denied" : code === 2 ? "unavailable" : code === 3 ? "timeout" : `error ${code}`;
}
