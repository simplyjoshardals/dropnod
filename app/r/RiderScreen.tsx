"use client";

import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import { CardMessage } from "@/components/CardMessage";
import { RiderPass, RiderSkeleton } from "@/components/RiderPass";
import { StaleBar } from "@/components/StaleBar";
import { deliverWithPin } from "@/lib/client/deliver";
import { useCard } from "@/lib/client/useCard";
import type { RiderCard } from "@/shared/card";

export function RiderScreen() {
  const { state, retry, replace, stale, checking, checkAgain, token } = useCard<RiderCard>("r", { refreshOnReturn: true });

  return (
    <main className="mx-auto w-full max-w-[440px] px-[20px] pb-10 pt-6">
      <p className="mb-5 flex items-center gap-2 font-bold">
        <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
        DropNod
      </p>
      {state.kind === "loading" && <RiderSkeleton slow={state.slow} />}
      {state.kind === "ready" && (
        <>
          {stale && <StaleBar checking={checking} onCheck={checkAgain} />}
          <RiderPass
            card={state.card}
            deliver={(pin) => (token ? deliverWithPin(token, pin) : Promise.resolve({ kind: "changed" as const }))}
            onCard={replace}
            onChanged={checkAgain}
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
