import type { ReactNode, Ref } from "react";

export const TONES = {
  go: "bg-go text-on-go",
  wait: "bg-wait text-on-wait",
  stop: "bg-stop text-on-stop",
} as const;

export interface Verdict {
  word: string;
  tone: keyof typeof TONES;
  line: string;
}

/**
 * The coloured top of the rider's and the vendor's pass: "Delivery pass" and the number, the verdict in big
 * display type, the reason, and one small line under it. Only "Go" gets the largest size.
 */
export function VerdictHeader({
  verdict,
  passNo,
  small,
  headingRef,
}: {
  verdict: Verdict;
  passNo: string;
  small?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className={`px-[20px] pb-4 pt-4 ${TONES[verdict.tone]}`}>
      <p className="flex items-center justify-between gap-3">
        <span>Delivery pass</span>
        <span className="font-bold tracking-widest">No. {passNo.toUpperCase()}</span>
      </p>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className={`mt-2 break-words font-display uppercase leading-[0.95] ${
          verdict.word === "Go" ? "text-[length:min(6rem,28vw)]" : "text-[length:min(4rem,15vw)]"
        }`}
      >
        {verdict.word}
      </h1>
      <p className="mt-2 break-words text-lead font-bold">{verdict.line}</p>
      {small && <p className="mt-2 break-words">{small}</p>}
    </header>
  );
}
