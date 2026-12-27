"use client";

import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import { CardMessage } from "@/components/CardMessage";
import { CustomerPass, PassSkeleton } from "@/components/CustomerPass";
import { GrowthPrompt } from "@/components/GrowthPrompt";
import { StaleBar } from "@/components/StaleBar";
import { confirmCard } from "@/lib/client/confirm";
import { saveDirections } from "@/lib/client/details";
import { requestNewTime } from "@/lib/client/reschedule";
import { useCard } from "@/lib/client/useCard";
import type { CustomerCard } from "@/shared/card";

export function CustomerScreen() {
  const { state, retry, replace, stale, checking, checkAgain, token } = useCard<CustomerCard>("c", { markSeen: true, refreshOnReturn: true });

  return (
    <main className="mx-auto w-full max-w-[440px] px-[20px] pb-10 pt-6">
      <p className="mb-5 flex items-center gap-2 font-bold">
        <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
        DropNod
      </p>
      {state.kind === "loading" && <PassSkeleton slow={state.slow} />}
      {state.kind === "ready" && (
        <>
          {stale && <StaleBar checking={checking} onCheck={checkAgain} />}
          <CustomerPass
            card={state.card}
            confirm={(version) => (token ? confirmCard(token, version) : Promise.resolve({ kind: "reload" as const }))}
            saveDetails={(version, directions) =>
              token ? saveDirections(token, version, directions) : Promise.resolve({ kind: "reload" as const })
            }
            requestTime={(version, details) =>
              token ? requestNewTime(token, version, details) : Promise.resolve({ kind: "reload" as const })
            }
            onCard={replace}
            onReload={retry}
          />
        </>
      )}
      {state.kind === "ready" && <GrowthPrompt status={state.card.status} />}
      {state.kind !== "loading" && state.kind !== "ready" && <CardMessage kind={state.kind} onRetry={retry} />}
      <noscript>
        <p className="mt-4 font-bold">DropNod needs JavaScript to show your delivery. Please turn it on, or open this link in another browser.</p>
      </noscript>
    </main>
  );
}
