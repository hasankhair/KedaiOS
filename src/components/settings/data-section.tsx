"use client";

import { Cloud, Database, Download, HardDrive, PlayCircle, RotateCcw, Sparkle, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { readableError } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiStatus } from "@/lib/ai/use-ai-status";
import { downloadFile } from "@/lib/csv";
import { formatDateTime, todayBusinessDate } from "@/lib/domain/dates";
import { SettingsSection } from "./settings-kit";

const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export function DataSection() {
  const { db, actions } = useStore();
  const status = useAiStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ name: string; text: string } | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [emptyName, setEmptyName] = useState("");
  const [emptyError, setEmptyError] = useState<string | null>(null);

  const counts: [string, number][] = [
    ["Products", db.products.length],
    ["Orders", db.orders.length],
    ["Customers", db.customers.length],
    ["Invoices", db.invoices.length],
    ["Payments", db.payments.length],
    ["Expenses", db.expenses.length],
    ["Stock movements", db.movements.length],
    ["Suppliers", db.suppliers.length],
    ["Activity entries", db.activity.length],
    ["AI logs", db.aiLogs.length],
  ];

  const exportBackup = () => {
    const filename = `kedaios-backup-${todayBusinessDate()}.json`;
    downloadFile(filename, JSON.stringify(db, null, 2), "application/json");
    toast.success(`Backup downloaded: ${filename}`);
  };

  const chooseBackup = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      toast.error(`Backup is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 5 MB.`);
      return;
    }
    if (!/\.json$/i.test(file.name) && file.type !== "application/json") {
      toast.error("Please choose a KedaiOS backup .json file.");
      return;
    }
    try {
      setPending({ name: file.name, text: await file.text() });
    } catch (e) {
      toast.error(readableError(e));
    }
  };

  const confirmImport = () => {
    if (!pending) return;
    try {
      actions.importBackup(pending.text);
      toast.success(`Backup restored from ${pending.name}`);
    } catch (e) {
      toast.error(e instanceof SyntaxError ? "This file is not valid JSON." : readableError(e));
    } finally {
      setPending(null);
    }
  };

  const startEmpty = () => {
    const name = emptyName.trim();
    if (!name) {
      setEmptyError("Enter your business name");
      return;
    }
    if (name.length > 120) {
      setEmptyError("Business name must be 120 characters or fewer");
      return;
    }
    try {
      actions.startEmpty(name);
      toast.success(`Started fresh as ${name}`);
      setEmptyOpen(false);
      setEmptyName("");
    } catch (e) {
      toast.error(readableError(e));
    }
  };

  return (
    <SettingsSection id="data" title="Data & storage" icon={<Database />} description="Where your records live, and how to back them up or start over.">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border p-4">
          <div className="flex items-center gap-2">
            <HardDrive className="size-4 text-brand-600" />
            <p className="text-sm font-semibold text-slate-900">Storage mode</p>
            <Badge tone="warning">Demo mode</Badge>
          </div>
          <p className="mt-1.5 text-sm text-slate-700">Demo mode — localStorage in this browser</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Everything is saved only in this browser on this device. Clearing browser data, using private browsing or switching devices means the data is not there. Export a backup
            regularly.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">Data created {formatDateTime(db.seededAt)}</p>
        </div>
        <div className="rounded-xl border border-border p-4">
          <div className="flex items-center gap-2">
            <Cloud className="size-4 text-sky-600" />
            <p className="text-sm font-semibold text-slate-900">Supabase (cloud)</p>
            {status === undefined ? (
              <Skeleton className="h-4 w-20" />
            ) : status?.supabase.configured ? (
              <Badge tone="info">Configured · sync planned</Badge>
            ) : (
              <Badge tone="neutral">Not configured</Badge>
            )}
          </div>
          {status?.supabase.configured ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Supabase environment variables are set and the Postgres schema with row-level security is in <code className="text-[11px]">supabase/migrations/0001_init.sql</code>.
              The cloud sync adapter is planned but not built in this MVP, so your data still stays in this browser.
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Optional. Set <code className="text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-[11px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to prepare for cloud
              storage. The schema is in <code className="text-[11px]">supabase/migrations/0001_init.sql</code>; the sync adapter is planned, so data stays local in this MVP.
            </p>
          )}
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Records in this browser</p>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {counts.map(([label, n]) => (
            <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] text-muted-foreground">{label}</dt>
              <dd className="tabular text-sm font-semibold text-slate-900">{n.toLocaleString("en-MY")}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={exportBackup}>
          <Download /> Export backup (JSON)
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Choose backup file" onChange={(e) => void chooseBackup(e.target.files?.[0])} />
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          <Upload /> Import backup
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="secondary" className="text-red-700 hover:bg-red-50">
              <RotateCcw /> Reset demo data
            </Button>
          }
          title="Reset to demo data?"
          description="This deletes every record in this browser (orders, products, invoices, expenses and settings) and loads fresh sample data. Export a backup first if you want to keep anything."
          confirmLabel="Reset demo data"
          onConfirm={() => {
            try {
              actions.resetDemo();
              toast.success("Demo data restored");
            } catch (e) {
              toast.error(readableError(e));
            }
          }}
        />
        <Button
          variant="secondary"
          className="text-red-700 hover:bg-red-50"
          onClick={() => {
            setEmptyError(null);
            setEmptyName("");
            setEmptyOpen(true);
          }}
        >
          <Sparkle /> Start with an empty business
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-100 bg-brand-50/50 p-3.5">
        <div className="flex items-start gap-3">
          <PlayCircle className="mt-0.5 size-4 shrink-0 text-brand-600" />
          <div>
            <p className="text-sm font-medium text-slate-900">Demo tour</p>
            <p className="text-xs text-muted-foreground">
              {db.settings.onboardingDismissed ? "The guided tour card is hidden on Overview." : "The guided tour card is showing on Overview."}
            </p>
          </div>
        </div>
        {db.settings.onboardingDismissed ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              try {
                actions.showOnboarding();
                toast.success("Demo tour will show on Overview");
              } catch (e) {
                toast.error(readableError(e));
              }
            }}
          >
            Show demo tour on Overview
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href="/">Go to Overview</Link>
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => {
          if (!o) setPending(null);
        }}
        title="Replace all data with this backup?"
        description={
          <>
            <p>
              Importing <strong className="break-all">{pending?.name}</strong> replaces everything currently stored in this browser. This cannot be undone.
            </p>
            <p className="mt-2 text-xs text-muted-foreground">Tip: export a backup of the current data first.</p>
          </>
        }
        confirmLabel="Replace data"
        onConfirm={confirmImport}
      />

      <Dialog open={emptyOpen} onOpenChange={setEmptyOpen}>
        <DialogContent
          size="sm"
          title="Start with an empty business?"
          description="All current data in this browser (including demo data) will be deleted. This cannot be undone."
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button variant="destructive" onClick={startEmpty}>
                Delete data and start empty
              </Button>
            </>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startEmpty();
            }}
          >
            <Field label="Business name" htmlFor="empty-name" error={emptyError} required>
              <Input
                id="empty-name"
                autoFocus
                value={emptyName}
                maxLength={120}
                placeholder="e.g. Kedai Runcit Pak Ali"
                aria-invalid={emptyError ? true : undefined}
                onChange={(e) => {
                  setEmptyName(e.target.value);
                  setEmptyError(null);
                }}
              />
            </Field>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsSection>
  );
}
