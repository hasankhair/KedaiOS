"use client";

import { AlertDialog as A } from "radix-ui";
import { type ReactNode, useState } from "react";
import { buttonVariants } from "./button";
import { cn } from "@/lib/utils";

/** Confirmation for destructive or business-changing actions. */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "danger",
  onConfirm,
  open,
  onOpenChange,
}: {
  trigger?: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "default";
  onConfirm: () => void | boolean | Promise<void | boolean>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internal, setInternal] = useState(false);
  const isOpen = open ?? internal;
  const setOpen = onOpenChange ?? setInternal;
  return (
    <A.Root open={isOpen} onOpenChange={setOpen}>
      {trigger ? <A.Trigger asChild>{trigger}</A.Trigger> : null}
      <A.Portal>
        <A.Overlay className="fixed inset-0 z-50 bg-navy-950/40 data-[state=open]:animate-fade-in" />
        <A.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-white p-5 shadow-pop data-[state=open]:animate-fade-in">
          <A.Title className="text-base font-semibold text-slate-900">{title}</A.Title>
          <A.Description asChild>
            <div className="mt-2 text-sm text-slate-600">{description}</div>
          </A.Description>
          <div className="mt-5 flex justify-end gap-2">
            <A.Cancel className={buttonVariants({ variant: "secondary" })}>Cancel</A.Cancel>
            <button
              type="button"
              className={cn(buttonVariants({ variant: tone === "danger" ? "destructive" : "default" }))}
              onClick={async () => {
                const keepOpen = (await onConfirm()) === false;
                if (!keepOpen) setOpen(false);
              }}
            >
              {confirmLabel}
            </button>
          </div>
        </A.Content>
      </A.Portal>
    </A.Root>
  );
}
