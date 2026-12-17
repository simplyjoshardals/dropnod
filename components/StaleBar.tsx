import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";

/** Shown above a pass whose latest check failed: the old pass is still on screen, and may be out of date. */
export function StaleBar({ checking, onCheck }: { checking: boolean; onCheck: () => void }) {
  return (
    <div className="mb-4 flex flex-col gap-3">
      <Notice tone="plain">This may be out of date. We could not check for changes. Check your internet.</Notice>
      <Button variant="secondary" onClick={onCheck} disabled={checking} aria-busy={checking}>
        {checking ? "Checking…" : "Check again"}
      </Button>
    </div>
  );
}
