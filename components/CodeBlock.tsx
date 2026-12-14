import { CopyButton } from "@/components/CopyButton";

/**
 * A code the person has to read out or type: the delivery PIN, later the gate code. Shown big in the
 * display font with wide spacing. It is a read-only box, so it can be selected if copying is blocked.
 */
export function CodeBlock({ id, label, value }: { id: string; label: string; value: string }) {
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
        className="w-full rounded-control border-2 border-ink bg-paper px-4 py-3 text-center font-display text-pin tracking-[0.35em]"
      />
      <CopyButton text={value} inputId={id} label={label} />
    </div>
  );
}
