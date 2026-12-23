import { SecurityCameraIcon, TicketIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { buttonClasses } from "@/components/Button";
import { PassPreview } from "@/components/PassPreview";

const STEPS = [
  ["You", "Fill in one short form. Send the links on WhatsApp."],
  [
    "Customer",
    // Kept together, so a line never ends on "4-".
    <>
      Taps Yes, says where to stop, gets a{" "}
      <span className="whitespace-nowrap">4-digit PIN</span>.
    </>,
  ],
  ["Rider", "Sees where to go. Enters that PIN at handover."],
] as const;

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-[440px] px-[20px] pb-12 md:max-w-[920px]">
      <header className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="flex min-h-14 items-center gap-2 font-bold">
          <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
          DropNod
        </p>
        <Link
          href="/v/"
          className="flex min-h-14 items-center font-bold underline underline-offset-4"
        >
          Your deliveries
        </Link>
      </header>

      {/* One column on a phone, in reading order. From 768px the words sit beside the pass, and the three steps run below both. */}
      <div className="grid grid-cols-1 gap-y-5 md:grid-cols-2 md:items-start md:gap-x-12 md:pt-6">
        <div>
          <h1 className="text-balance font-display text-pin uppercase leading-[0.95] lg:text-question [@media(max-height:699px)]:text-window">
            Make sure they’re in before your rider leaves
          </h1>
          <p className="mt-3 text-pretty md:text-lead">
            For people who sell online and send orders by rider. DropNod isn’t a
            courier: you use your own.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <PassPreview />
          <Link href="/new" className={buttonClasses("primary", "text-center")}>
            <TicketIcon aria-hidden="true" weight="bold" size={24} />
            Make a delivery pass
          </Link>
          <p className="text-center text-ink-soft">
            Free. No sign-up. No app to install.
          </p>
        </div>

        <section aria-labelledby="how" className="pt-3 md:col-span-2">
          <h2
            id="how"
            className="mb-2 font-display text-lead uppercase tracking-wider"
          >
            How it works
          </h2>
          <ol className="md:grid md:grid-cols-3 md:gap-x-6">
            {STEPS.map(([who, what]) => (
              <li
                key={who}
                className="text-pretty border-t-2 border-dashed border-ink py-3"
              >
                <strong className="block">{who}</strong>
                {what}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
