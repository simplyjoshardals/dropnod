import { CopyButton } from "@/components/CopyButton";

/**
 * A code the person has to read out or type: the delivery PIN, later the gate code. Shown big in the
 * display font with wide spacing. It is a read-only box, so it can be selected by hand.
 * `copy={false}` leaves out the Copy button, for a code that is only read out.
 */
export function CodeBlock({ id, label, value, copy = true }: { id: string; label: string; value: string; copy?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        readOnly
        value={value}
        inputMode="none"
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-control border-2 border-ink bg-paper px-4 py-3 text-center font-display text-[length:min(2.5rem,14vw)] leading-normal tracking-[0.35em]"
      />
      {copy && <CopyButton text={value} inputId={id} label={label} />}
    </div>
  );
}
