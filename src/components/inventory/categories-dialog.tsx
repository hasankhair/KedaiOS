"use client";

import { Check, Pencil, Plus, Tags, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useStore } from "@/components/providers/store-provider";
import { runAction } from "@/components/shared/use-action";
import { tryAction } from "./try-action";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import type { Category } from "@/lib/domain/schemas";

export function CategoriesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <CategoriesBody /> : null}</Dialog>;
}

function CategoriesBody() {
  const { db, actions } = useStore();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const categories = [...db.categories].sort((a, b) => a.name.localeCompare(b.name));
  const count = (id: string) => db.products.filter((p) => p.categoryId === id && !p.archived).length;

  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (runAction(() => actions.createCategory(name), `Category “${name.trim()}” added`)) setName("");
  }

  function saveRename(e?: FormEvent) {
    e?.preventDefault();
    if (!editing) return;
    if (tryAction(() => actions.renameCategory(editing.id, editing.name), "Category renamed")) setEditing(null);
  }

  return (
    <DialogContent title="Manage categories" description="Group products for filtering and reports.">
      <form onSubmit={add} className="flex gap-2">
        <Input aria-label="New category name" placeholder="New category, e.g. Frozen food" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <Button type="submit" disabled={!name.trim()}>
          <Plus /> Add
        </Button>
      </form>
      {categories.length ? (
        <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2">
              {editing?.id === c.id ? (
                <form onSubmit={saveRename} className="flex flex-1 items-center gap-2">
                  <Input
                    aria-label={`Rename ${c.name}`}
                    value={editing.name}
                    onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        setEditing(null);
                      }
                    }}
                    maxLength={60}
                    autoFocus
                  />
                  <Button type="submit" size="icon-sm" aria-label="Save name" disabled={!editing.name.trim()}>
                    <Check />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Cancel rename" onClick={() => setEditing(null)}>
                    <X />
                  </Button>
                </form>
              ) : (
                <>
                  <span className="flex-1 text-sm text-slate-900">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{count(c.id)} product(s)</span>
                  <Button variant="ghost" size="icon-sm" aria-label={`Rename ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}>
                    <Trash2 className="text-red-500" />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Tags />} title="No categories yet" description="Add one above." />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete category “${deleting?.name ?? ""}”?`}
        description={
          deleting ? (
            <p>
              {db.products.filter((p) => p.categoryId === deleting.id).length} product(s) in this category will become <strong>Uncategorised</strong>. The
              products themselves are not deleted.
            </p>
          ) : null
        }
        confirmLabel="Delete category"
        onConfirm={() => {
          if (!deleting) return;
          if (!tryAction(() => actions.deleteCategory(deleting.id), "Category deleted")) return false;
        }}
      />
    </DialogContent>
  );
}
