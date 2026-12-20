"use client";

import { SecurityCameraIcon } from "@phosphor-icons/react/dist/ssr";
import { CardMessage } from "@/components/CardMessage";
import { StaleBar } from "@/components/StaleBar";
import { VendorPass, VendorSkeleton } from "@/components/VendorPass";
import { saveRider } from "@/lib/client/rider";
import { approveNewTime, declineNewTime, moveTime } from "@/lib/client/vendorAnswer";
import { useCard } from "@/lib/client/useCard";
import type { VendorCard } from "@/shared/card";

/** The card holds paths; the page adds its own address, so the links work wherever the site is hosted. */
const absolute = (path: string) => `${window.location.origin}${path}`;

export function VendorScreen() {
  const { state, retry, replace, token, stale, checking, checkAgain, refreshed } = useCard<VendorCard>("v", { refreshOnReturn: true });

  return (
    <main className="mx-auto w-full max-w-[440px] px-[20px] pb-10 pt-6">
      <p className="mb-5 flex items-center gap-2 font-bold">
        <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
        DropNod
      </p>
      {state.kind === "loading" && <VendorSkeleton slow={state.slow} />}
      {state.kind === "ready" && (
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
            refreshed={refreshed}
            onCard={replace}
            onReload={retry}
          />
        </>
      )}
      {state.kind !== "loading" && state.kind !== "ready" && <CardMessage kind={state.kind} onRetry={retry} />}
      <noscript>
        <p className="mt-4 font-bold">DropNod needs JavaScript to show this delivery. Please turn it on, or open this link in another browser.</p>
      </noscript>
    </main>
  );
}
