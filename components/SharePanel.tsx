"use client";

import { CheckCircleIcon } from "@/components/icons/CheckCircleIcon";
import { EyeIcon } from "@/components/icons/EyeIcon";
import { Button, buttonClasses } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { type ShareLinks, ShareButtons } from "@/components/ShareButtons";
import { firstName } from "@/lib/client/share";
import type { VendorCard } from "@/shared/card";

export interface Created {
  card: VendorCard;
  /** Full addresses, ready to send. */
  links: ShareLinks;
  storageOk: boolean;
  /** When the pass was made, so the greeting and "today" in the messages are fixed and testable. */
  createdAt: number;
}

/** What the vendor sees once the pass exists: three ways to send a link, and the links themselves. */
export function SharePanel({ created, onAnother }: { created: Created; onAnother: () => void }) {
  const { card, links, createdAt } = created;

  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-3 rounded-pass bg-go p-4 font-bold text-on-go">
        <CheckCircleIcon aria-hidden="true" weight="fill" size={32} className="shrink-0" />
        Your pass for {firstName(card.buyerName)} is ready.
      </h1>

      {!created.storageOk && (
        <Notice>This browser does not let us save on this device. Send your private link to yourself now. It is the only way back to this pass.</Notice>
      )}

      <ShareButtons card={card} links={links} now={createdAt} />

      {/* A full page load, so the pass screen reads its token from the address as it does from any link. */}
      <a href={links.vendor} className={buttonClasses("secondary", "text-center")}>
        <EyeIcon aria-hidden="true" weight="bold" size={26} />
        See this delivery
      </a>

      <Button variant="secondary" onClick={onAnother}>
        Create another pass
      </Button>
    </div>
  );
}
