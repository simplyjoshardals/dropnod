import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import { TicketIcon } from "@/components/icons/TicketIcon";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/Button";

/** A guide page: plain text with one button to /new at the end. Written for people who read with difficulty (056). */
export function Guide({ title, intro, offer, children }: { title: string; intro: string; offer: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[640px] px-[20px] pb-12">
      <header>
        <Link href="/" className="inline-flex min-h-14 items-center gap-2 font-bold">
          <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
          DropNod
        </Link>
      </header>

      <h1 className="text-balance font-display text-pin uppercase leading-[1.05]">{title}</h1>
      <p className="mt-3 mb-5 text-pretty text-lead">{intro}</p>

      {children}

      <div className="border-t-2 border-dashed border-ink pt-5">
        <p className="mb-3 text-pretty">{offer}</p>
        <Link href="/new" className={buttonClasses("primary", "text-center")}>
          <TicketIcon aria-hidden="true" weight="bold" size={24} />
          Make a delivery pass
        </Link>
      </div>
    </main>
  );
}
