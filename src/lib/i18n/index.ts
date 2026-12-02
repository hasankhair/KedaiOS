/**
 * Lightweight i18n. English is complete; Bahasa Melayu covers navigation and common labels (preview).
 * Add keys to `en` first; `ms` falls back to English for missing keys.
 */
const en = {
  "nav.overview": "Overview",
  "nav.brain": "AI Business Brain",
  "nav.orders": "Orders",
  "nav.inventory": "Inventory",
  "nav.expenses": "Expenses & Receipts",
  "nav.invoices": "Invoices",
  "nav.reports": "Reports",
  "nav.settings": "Settings",
  "common.demoMode": "Demo Mode",
  "common.search": "Search",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.notifications": "Notifications",
  "common.collapse": "Collapse sidebar",
  "common.expand": "Expand sidebar",
} as const;

export type MessageKey = keyof typeof en;
type Dictionary = Partial<Record<MessageKey, string>>;

const ms: Dictionary = {
  "nav.overview": "Ringkasan",
  "nav.brain": "Otak Perniagaan AI",
  "nav.orders": "Pesanan",
  "nav.inventory": "Inventori",
  "nav.expenses": "Perbelanjaan & Resit",
  "nav.invoices": "Invois",
  "nav.reports": "Laporan",
  "nav.settings": "Tetapan",
  "common.demoMode": "Mod Demo",
  "common.search": "Cari",
  "common.save": "Simpan",
  "common.cancel": "Batal",
  "common.notifications": "Notifikasi",
  "common.collapse": "Kecilkan bar sisi",
  "common.expand": "Besarkan bar sisi",
};

export const dictionaries: Record<"en" | "ms", Dictionary> = { en, ms };

export function translate(lang: "en" | "ms", key: MessageKey): string {
  return dictionaries[lang][key] ?? en[key];
}
