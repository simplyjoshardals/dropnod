"use client";

import { useState } from "react";
import { describeGeoError, formatReport, type SpikeReadings } from "@/shared/spikeReport";

const KEY = "dropnod-spike";

export function Spike() {
  const [r, setR] = useState<SpikeReadings>({ openedFrom: "not chosen" });
  const set = (patch: SpikeReadings) => setR((prev) => ({ ...prev, ...patch }));

  function readPage() {
    set({
      userAgent: navigator.userAgent,
      referrer: document.referrer || "(none)",
      hashAtLoad: window.location.hash || "(no fragment arrived)",
    });
  }

  function hideFragment() {
    try {
      history.replaceState(null, "", window.location.pathname);
      set({ hrefAfterReplace: window.location.href });
    } catch (e) {
      set({ hrefAfterReplace: `failed: ${String(e)}` });
    }
  }

  function save() {
    try {
      const previous = localStorage.getItem(KEY);
      set({ storagePrevious: previous ?? "(nothing saved earlier)" });
      const stamp = new Date().toISOString();
      localStorage.setItem(KEY, stamp);
      set({ storageWrite: localStorage.getItem(KEY) === stamp ? `ok, saved ${stamp}` : "write did not stick" });
    } catch (e) {
      set({ storageWrite: `blocked: ${String(e)}` });
    }
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      set({ gps: "not supported" });
      return;
    }
    set({ gps: "asking..." });
    const start = Date.now();
    navigator.geolocation.getCurrentPosition(
      (p) => set({ gps: `ok, accuracy ${Math.round(p.coords.accuracy)} m, ${Date.now() - start} ms` }),
      (e) => set({ gps: `${describeGeoError(e.code)} after ${Date.now() - start} ms (${e.message})` }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  const button = "block w-full rounded-control border-2 border-ink px-4 py-4 text-left font-bold";

  return (
    <main className="mx-auto max-w-[440px] space-y-4 p-5">
      <h1 className="text-lead font-bold">DropNod spike (temporary)</h1>

      <label className="block">
        <span className="font-bold">Where did you open this link?</span>
        <select
          className="mt-1 block w-full border-2 border-ink bg-paper p-3"
          value={r.openedFrom}
          onChange={(e) => set({ openedFrom: e.target.value })}
        >
          <option>not chosen</option>
          <option>WhatsApp chat link (default browser)</option>
          <option>WhatsApp Status link</option>
          <option>WhatsApp business message link</option>
          <option>X app link</option>
          <option>Typed in browser</option>
          <option>Other</option>
        </select>
      </label>

      <button className={button} onClick={readPage}>1. Read this page</button>
      <button className={button} onClick={hideFragment}>2. Hide the fragment</button>
      <button className={button} onClick={save}>3. Save and read back</button>
      <button className={button} onClick={locate}>4. Get my location</button>

      <p className="font-bold">5. Links out (tap each, note what opens)</p>
      <ul className="space-y-2">
        <li><a className="underline" href="tel:+2348000000000">Call a number</a></li>
        <li><a className="underline" href="https://wa.me/2348000000000?text=test">Open WhatsApp chat</a></li>
        <li><a className="underline" href="https://www.google.com/maps/search/?api=1&query=6.4281,3.4219">Open Google Maps</a></li>
      </ul>

      <label className="block">
        <span className="font-bold">Results: copy this and send it to Claude</span>
        <textarea readOnly rows={12} className="mt-1 block w-full border-2 border-ink bg-paper p-3 text-sm" value={formatReport(r)} />
      </label>
    </main>
  );
}
