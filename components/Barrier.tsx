import type { BarrierState } from "@/shared/barrier";

const RAISED_DEGREES = -9;

// Red and white stripes stay the same in light and dark mode, like a real barrier.
const STRIPES =
  "repeating-linear-gradient(115deg, #a30f16 0 34px, #ffffff 34px 68px)";

/**
 * The estate barrier. Decorative only: the state is always written in words
 * next to it, so it is hidden from screen readers.
 * `lifting` is the moment of confirmation and ends at the same angle as `up`.
 * The movement is switched off when the person asks for reduced motion.
 */
export function Barrier({
  state,
  className = "",
}: {
  state: BarrierState;
  className?: string;
}) {
  const angle = state === "down" ? 0 : RAISED_DEGREES;

  return (
    <div
      aria-hidden="true"
      data-state={state}
      className={`relative h-28 w-full ${className}`}
    >
      <div className="absolute bottom-0 left-0 h-24 w-9 rounded-control border-2 border-ink bg-ink" />
      <div
        data-arm
        className="absolute left-6 top-[52px] h-7 right-0 origin-left border-2 border-ink transition-transform duration-[600ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
        style={{ backgroundImage: STRIPES, transform: `rotate(${angle}deg)` }}
      />
    </div>
  );
}
