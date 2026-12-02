"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { parseMoneyToSen, senToInput } from "@/lib/domain/money";
import { cn } from "@/lib/utils";

/**
 * RM amount input. Holds the text locally and reports sen (or null when blank/invalid) to the parent.
 */
export function MoneyInput({
  valueSen,
  onChange,
  allowEmpty = false,
  className,
  id,
  placeholder = "0.00",
  invalid,
  disabled,
  ariaLabel,
}: {
  valueSen: number | null;
  onChange: (sen: number | null) => void;
  allowEmpty?: boolean;
  className?: string;
  id?: string;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(senToInput(valueSen));
  const [focused, setFocused] = useState(false);
  // Sync from the parent while not editing (derived state during render, no effect needed).
  const [lastValue, setLastValue] = useState(valueSen);
  if (!focused && valueSen !== lastValue) {
    setLastValue(valueSen);
    setText(senToInput(valueSen));
  }
  const parsed = text.trim() === "" ? null : parseMoneyToSen(text);
  const bad = invalid || (text.trim() !== "" && parsed === null) || (!allowEmpty && text.trim() === "" && !focused && valueSen === null);
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">RM</span>
      <Input
        id={id}
        inputMode="decimal"
        aria-label={ariaLabel}
        aria-invalid={bad || undefined}
        disabled={disabled}
        className="tabular pl-9 text-right"
        placeholder={placeholder}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (parsed !== null) setText(senToInput(parsed));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim() === "" ? null : parseMoneyToSen(e.target.value);
          if (e.target.value.trim() === "") onChange(allowEmpty ? null : 0);
          else if (v !== null) onChange(v);
        }}
      />
    </div>
  );
}
