"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";

/**
 * A native modal `<dialog>`, for cancel and delete only. It is drawn by the parent only while it is open: it opens
 * when it appears and closes when it goes. The browser keeps focus inside and closes it on Esc. When it goes, focus returns to
 * the button that opened it (the browser does not do that for a dialog that is removed). Focus starts on the element marked `data-autofocus` (the safe choice, or the box to
 * type in), otherwise on the first control. `onClose` is asked for on Esc and on a tap outside, and never while
 * `busy`, so a send that is under way cannot be walked away from.
 */
export function Dialog({
  title,
  busy = false,
  onClose,
  children,
}: {
  title: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Esc: the page decides (the native close is stopped, so a busy dialog stays).
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      // A tap on the dimmed page lands on the dialog itself; a tap inside lands on what is inside.
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-40px)] w-[calc(100%-40px)] max-w-[400px] overflow-y-auto overscroll-contain rounded-pass border-2 border-ink bg-ground text-ink backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id={titleId} className="break-words font-display text-window uppercase leading-none">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
