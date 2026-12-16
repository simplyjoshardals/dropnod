import { CopyButton } from "@/components/CopyButton";

/** Codes longer than this wrap onto lines at a smaller size instead of being cut off. */
const ONE_LINE = 8;

/**
 * A code the person has to read out or type: the delivery PIN, or the gate code (`size="gate"`). Shown big
 * in the display font. It is a read-only box, so it can be selected by hand.
 * `copy={false}` leaves out the Copy button, for a code that is only read out.
 */
export function CodeBlock({
  id,
  label,
  value,
  copy = true,
  size = "pin",
}: {
  id: string;
  label: string;
  value: string;
  copy?: boolean;
  size?: "pin" | "gate";
}) {
  const box = {
    id,
    readOnly: true,
    value,
    inputMode: "none" as const,
    onFocus: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => e.currentTarget.select(),
  };
  const base = "w-full rounded-control border-ink bg-paper text-center font-display";

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {size === "pin" ? (
        <input {...box} className={`${base} border-2 px-4 py-3 text-[length:min(2.5rem,14vw)] leading-normal tracking-[0.35em]`} />
      ) : value.length <= ONE_LINE ? (
        // Up to 72px, smaller when the code is longer or the screen narrower, so it is never cut off.
        <input
          {...box}
          className={`${base} border-[3px] px-2 py-2 leading-tight tracking-[0.08em]`}
          style={{ fontSize: `min(4.5rem, calc((min(100vw, 440px) - 110px) / ${(Math.max(value.length, 4) * 0.6).toFixed(1)}))` }}
        />
      ) : (
        <textarea
          {...box}
          rows={Math.ceil(value.length / 14)}
          className={`${base} resize-none break-all border-[3px] px-2 py-2 text-[length:min(1.875rem,9vw)] leading-tight`}
        />
      )}
      {copy && <CopyButton text={value} inputId={id} label={label} />}
    </div>
  );
}
