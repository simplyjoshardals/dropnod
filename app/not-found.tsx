import { HouseIcon } from "@/components/icons/HouseIcon";
import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import { WarningIcon } from "@/components/icons/WarningIcon";
import type { Metadata } from "next";
import Link from "next/link";
import { Barrier } from "@/components/Barrier";

export const metadata: Metadata = {
  title: "Wrong gate | DropNod",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col">
      <section className="bg-stop px-5 pb-6 pt-8 text-on-stop">
        <p className="flex items-center gap-2 text-lead font-bold">
          <WarningIcon aria-hidden="true" weight="fill" size={28} />
          Page not found
        </p>
        <h1 className="mt-3 font-display text-verdict uppercase leading-[0.9]">
          Wrong
          <br />
          gate
        </h1>
      </section>

      <div className="px-5">
        <Barrier state="down" className="mt-4" />
      </div>

      <section className="flex flex-1 flex-col gap-6 px-5 pb-8 pt-4">
        <p className="text-lead">
          We could not find that page. If someone sent you a link, ask them to
          send it again.
        </p>
        <Link
          href="/"
          className="flex h-14 items-center justify-center gap-2 rounded-control bg-ink px-6 text-lead font-bold text-ground"
        >
          <HouseIcon aria-hidden="true" weight="bold" size={24} />
          Go to DropNod home
        </Link>
        <p className="mt-auto flex items-center gap-2 text-ink-soft">
          <SecurityCameraIcon aria-hidden="true" weight="bold" size={20} />
          DropNod
        </p>
      </section>
    </main>
  );
}
