"use client";

import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import { useEffect, useRef, useState } from "react";
import { CardMessage } from "@/components/CardMessage";
import { ContactOptOut } from "@/components/ContactOptOut";
import { Logbook } from "@/components/Logbook";
import { PassDeleted } from "@/components/PassDeleted";
import { StaleBar } from "@/components/StaleBar";
import { VendorPass, VendorSkeleton } from "@/components/VendorPass";
import { withdrawContact } from "@/lib/client/contact";
import { saveRider } from "@/lib/client/rider";
import { loadSchemas } from "@/lib/client/loadSchemas";
import { removePass } from "@/lib/client/storage";
import { approveNewTime, declineNewTime, moveTime } from "@/lib/client/vendorAnswer";
import { cancelDelivery, deletePass, deliverWithoutPin } from "@/lib/client/vendorClose";
import { useCard } from "@/lib/client/useCard";
import { useHash } from "@/lib/client/useHash";
import type { VendorCard } from "@/shared/card";

/** The card holds paths; the page adds its own address, so the links work wherever the site is hosted. */
const absolute = (path: string) => `${window.location.origin}${path}`;

/** `/v/` is the logbook; `/v/#…` is one pass. A link that is wrong still says so, rather than showing the list. */
export function VendorScreen() {
  const hash = useHash();
  const logbook = hash === ""; // also the address "/v/#", which "All deliveries" leads to
  const main = useRef<HTMLElement>(null);
  const shown = useRef<string | undefined>(undefined);

  // Moving between the list and a pass does not load a page, so tell a screen reader, and start a pass at the top.
  // The list puts itself back where it was.
  useEffect(() => {
    if (hash === undefined) return;
    if (shown.current !== undefined && shown.current !== hash) {
      if (hash !== "") window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
    shown.current = hash;
  }, [hash]);

  return (
    <main ref={main} tabIndex={-1} style={{ outline: "none" }} className="mx-auto w-full max-w-[440px] px-[20px] pb-10 pt-6">
      <div className="mb-3 flex min-h-12 flex-wrap items-center justify-between gap-x-4">
        <p className="flex items-center gap-2 font-bold">
          <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
          DropNod
        </p>
        {hash !== undefined && !logbook && (
          // A bare "#" changes the view without loading the page again, so it also works on a poor network.
          <a href="#" className="flex min-h-12 items-center font-bold underline underline-offset-4">
            All deliveries
          </a>
        )}
      </div>
      {/* Keyed by link: "Pass deleted" and the like must not carry over to the next pass. */}
      {logbook ? <Logbook /> : <Pass key={hash} />}
      <noscript>
        <p className="mt-4 font-bold">DropNod needs JavaScript to show this delivery. Please turn it on, or open this link in another browser.</p>
      </noscript>
    </main>
  );
}

function Pass() {
  const { state, retry, replace, token, stale, checking, checkAgain, refreshed } = useCard<VendorCard>("v", { refreshOnReturn: true });
  // Once the vendor has deleted the pass, this page says so, whatever the pass reads like from the server afterwards.
  const [deleted, setDeleted] = useState(false);
  // Fetch what saving needs once the pass is showing, so it is there before the first tap, also on a poor network.
  const ready = state.kind === "ready";
  useEffect(() => {
    if (ready) void loadSchemas();
  }, [ready]);

  return (
    <>
      {deleted && <PassDeleted />}
      {!deleted && state.kind === "loading" && <VendorSkeleton slow={state.slow} />}
      {!deleted && state.kind === "ready" && (
        <>
          {stale && <StaleBar checking={checking} onCheck={checkAgain} />}
          <VendorPass
            card={state.card}
            links={{
              customer: absolute(state.card.links.customer),
              rider: absolute(state.card.links.rider),
              vendor: absolute(state.card.links.vendor),
            }}
            saveRider={(version, rider) =>
              token ? saveRider(token, version, rider) : Promise.resolve({ kind: "reload" as const })
            }
            answers={{
              approve: (version, requestedStart) =>
                token ? approveNewTime(token, version, requestedStart) : Promise.resolve({ kind: "reload" as const }),
              decline: (version, keptStart) =>
                token ? declineNewTime(token, version, keptStart) : Promise.resolve({ kind: "reload" as const }),
              move: (version, windowStart) =>
                token ? moveTime(token, version, windowStart) : Promise.resolve({ kind: "reload" as const }),
            }}
            closes={{
              cancel: (version) => (token ? cancelDelivery(token, version) : Promise.resolve({ kind: "reload" as const })),
              deliverNoPin: (version, reason) =>
                token ? deliverWithoutPin(token, version, reason) : Promise.resolve({ kind: "reload" as const }),
              remove: (version) => (token ? deletePass(token, version) : Promise.resolve({ kind: "reload" as const })),
            }}
            refreshed={refreshed}
            onCard={replace}
            onDeleted={() => {
              // The private link and the customer's name should not outlive the pass on this device. If storage
              // refuses, the vendor still sees "Pass deleted": the pass is gone from the server either way.
              removePass(state.card.links.vendor);
              setDeleted(true);
            }}
            onReload={retry}
          />
          <ContactOptOut
            optedIn={state.card.contactOptIn}
            withdraw={() => (token ? withdrawContact(token) : Promise.resolve({ kind: "reload" as const }))}
            onCard={replace}
            onReload={retry}
          />
        </>
      )}
      {!deleted && state.kind !== "loading" && state.kind !== "ready" && <CardMessage kind={state.kind} onRetry={retry} />}
    </>
  );
}
