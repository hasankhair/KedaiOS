"use client";

import { ImagePlus, Store, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { readableError, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { resizeImageToDataUrl, validateImageFile } from "@/lib/image";
import type { BusinessProfileInput } from "@/lib/services/settings.service";
import { SettingsSection } from "./settings-kit";

type TextField = Exclude<keyof BusinessProfileInput, "logoDataUrl">;

export function BusinessProfileSection() {
  const { db, actions } = useStore();
  const b = db.business;
  const initial: BusinessProfileInput = {
    name: b.name,
    ownerName: b.ownerName,
    phone: b.phone,
    email: b.email,
    address: b.address,
    registrationNo: b.registrationNo,
    logoDataUrl: b.logoDataUrl,
  };
  const [form, setForm] = useState<BusinessProfileInput>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [processing, setProcessing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = (Object.keys(initial) as (keyof BusinessProfileInput)[]).some((k) => initial[k] !== form[k]);

  const set = (k: TextField, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: "" }));
  };

  const onLogo = async (file: File | undefined) => {
    if (!file) return;
    const err = validateImageFile(file, 5 * 1024 * 1024);
    if (err) {
      toast.error(err);
      return;
    }
    setProcessing(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      setForm((f) => ({ ...f, logoDataUrl: dataUrl }));
      setErrors((e) => ({ ...e, logoDataUrl: "" }));
    } catch (e) {
      toast.error(readableError(e));
    } finally {
      setProcessing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = () => {
    const input: BusinessProfileInput = { ...form, email: form.email.trim() };
    try {
      actions.updateBusinessProfile(input);
      setErrors({});
      toast.success("Business profile saved");
    } catch (e) {
      setErrors(zodFieldErrors(e));
      toast.error(readableError(e));
    }
  };

  const text = (k: TextField, label: string, opts: { required?: boolean; type?: string; placeholder?: string; hint?: string } = {}) => (
    <Field label={label} htmlFor={`bp-${k}`} error={errors[k]} required={opts.required} hint={opts.hint}>
      <Input
        id={`bp-${k}`}
        type={opts.type ?? "text"}
        value={form[k]}
        placeholder={opts.placeholder}
        aria-invalid={errors[k] ? true : undefined}
        onChange={(e) => set(k, e.target.value)}
      />
    </Field>
  );

  return (
    <SettingsSection
      id="profile"
      title="Business profile"
      icon={<Store />}
      description="Shown on invoices and across the app."
      footer={
        <>
          {dirty ? (
            <Button
              variant="ghost"
              onClick={() => {
                setForm(initial);
                setErrors({});
              }}
            >
              Discard changes
            </Button>
          ) : null}
          <Button onClick={save} disabled={!dirty || processing}>
            Save profile
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[180px_1fr]">
        <div className="flex flex-col items-start gap-2">
          <span className="text-xs font-medium text-slate-700">Logo</span>
          <div className="flex size-28 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-slate-50">
            {form.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
              <img src={form.logoDataUrl} alt="Business logo preview" className="size-full object-contain" />
            ) : (
              <Store className="size-8 text-slate-300" aria-hidden />
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="sr-only" aria-label="Upload logo" onChange={(e) => void onLogo(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={processing}>
              <ImagePlus /> {processing ? "Processing…" : form.logoDataUrl ? "Replace" : "Upload"}
            </Button>
            {form.logoDataUrl ? (
              <Button variant="ghost" size="sm" onClick={() => setForm((f) => ({ ...f, logoDataUrl: null }))} aria-label="Remove logo">
                <Trash2 /> Remove
              </Button>
            ) : null}
          </div>
          <p className="text-[11px] text-muted-foreground">PNG or JPG, resized to 256 px.</p>
          {errors.logoDataUrl ? <p className="text-xs text-red-600">{errors.logoDataUrl}</p> : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("name", "Business name", { required: true })}
          {text("ownerName", "Owner name")}
          {text("phone", "Phone", { type: "tel", placeholder: "012-345 6789" })}
          {text("email", "Email", { type: "email", placeholder: "hello@yourbusiness.my" })}
          {text("registrationNo", "Registration no. (SSM)", { placeholder: "e.g. 202401234567 (1234567-X)" })}
          <Field label="Address" htmlFor="bp-address" error={errors.address} className="sm:col-span-2">
            <Textarea id="bp-address" rows={3} className="min-h-20" value={form.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
        </div>
      </div>
    </SettingsSection>
  );
}
