import { addDays, businessDateTimeToIso, dayOfWeek, todayBusinessDate } from "@/lib/domain/dates";
import { createRng } from "@/lib/domain/ids";
import { type Ctx, type Database, type OrderSource, type Product, SCHEMA_VERSION, zDatabase } from "@/lib/domain/schemas";
import { createExpense, createInventoryPurchase } from "@/lib/services/expense.service";
import { applyMovement, getStockStatus } from "@/lib/services/inventory.service";
import { generateInvoiceFromOrder, recordPayment } from "@/lib/services/invoice.service";
import { checkFulfilment, createOrder, transitionOrder } from "@/lib/services/order.service";
import { assertInvariants } from "@/lib/services/transaction";

export const DEMO_BUSINESS_ID = "biz_demo_kedai_aina";
export const DEMO_USER_ID = "usr_demo_aina";

/** A blank business with sensible Malaysian defaults. */
export function createEmptyDatabase(now: Date, opts: { businessName?: string; withBusinessId?: string } = {}): Database {
  const nowIso = now.toISOString();
  const businessId = opts.withBusinessId ?? DEMO_BUSINESS_ID;
  return {
    schemaVersion: SCHEMA_VERSION,
    seededAt: nowIso,
    user: { id: DEMO_USER_ID, name: "Nurul Aina", email: "aina@kedaiaina.my", role: "owner" },
    business: {
      id: businessId,
      ownerId: DEMO_USER_ID,
      name: opts.businessName ?? "Kedai Makan Aina",
      ownerName: "Nurul Aina binti Rahman",
      phone: "+60 12-678 4321",
      email: "hello@kedaiaina.my",
      address: "No. 12, Jalan Reko, Taman Kajang Utama, 43000 Kajang, Selangor",
      registrationNo: "SSM 202303045678 (JM0912345-X)",
      logoDataUrl: null,
      currency: "MYR",
      timezone: "Asia/Kuala_Lumpur",
      createdAt: nowIso,
    },
    settings: {
      businessId,
      orderPrefix: "ORD",
      nextOrderSeq: 1,
      invoicePrefix: "INV",
      nextInvoiceSeq: 1,
      invoiceDueDays: 14,
      paymentInstructions: "Bank transfer to Maybank 5123 4567 8901 (Kedai Makan Aina) or scan our DuitNow QR. Please send proof of payment via WhatsApp.",
      taxEnabled: false,
      taxLabel: "SST",
      taxRateBps: 600,
      taxRegistrationNo: "",
      language: "en",
      lowStockAlerts: true,
      onboardingDismissed: false,
    },
    customers: [],
    categories: [],
    suppliers: [],
    products: [],
    orders: [],
    movements: [],
    expenses: [],
    invoices: [],
    payments: [],
    notifications: [],
    activity: [],
    aiLogs: [],
  };
}

interface ProductSeed {
  key: string;
  name: string;
  sku: string;
  cat: string;
  price: number;
  cost: number | null;
  unit: string;
  min: number;
  target: number;
  weight: number;
  supplier: string;
  restockEvery: number;
  aliases: string[];
  description: string;
}

const PRODUCTS: ProductSeed[] = [
  { key: "nla", name: "Nasi Lemak Ayam", sku: "NLA-001", cat: "Rice & Meals", price: 950, cost: 420, unit: "pack", min: 15, target: 55, weight: 15, supplier: "Dapur Selera Kajang Enterprise", restockEvery: 2, aliases: ["nasi lemak ayam goreng", "nlayam"], description: "Coconut rice with fried chicken, sambal, egg, peanuts and anchovies." },
  { key: "nlb", name: "Nasi Lemak Biasa", sku: "NLB-001", cat: "Rice & Meals", price: 450, cost: 180, unit: "pack", min: 15, target: 50, weight: 10, supplier: "Dapur Selera Kajang Enterprise", restockEvery: 2, aliases: ["nasi lemak telur", "nasi lemak kosong"], description: "Classic nasi lemak with sambal, egg, peanuts and anchovies." },
  { key: "nah", name: "Nasi Ayam Hainan", sku: "NAH-001", cat: "Rice & Meals", price: 1000, cost: 450, unit: "pack", min: 8, target: 30, weight: 6, supplier: "Dapur Selera Kajang Enterprise", restockEvery: 2, aliases: ["chicken rice", "nasi ayam"], description: "Hainanese steamed chicken rice with chilli sauce." },
  { key: "mgm", name: "Mee Goreng Mamak", sku: "MGM-001", cat: "Noodles", price: 750, cost: 300, unit: "pack", min: 10, target: 35, weight: 8, supplier: "Dapur Selera Kajang Enterprise", restockEvery: 2, aliases: ["mee goreng", "fried noodles"], description: "Spicy mamak-style fried yellow noodles." },
  { key: "ktg", name: "Kuey Teow Goreng", sku: "KTG-001", cat: "Noodles", price: 800, cost: 320, unit: "pack", min: 8, target: 25, weight: 5, supplier: "Dapur Selera Kajang Enterprise", restockEvery: 2, aliases: ["char kuey teow", "kuey teow"], description: "Wok-fried flat rice noodles." },
  { key: "bgs", name: "Burger Special", sku: "BGS-001", cat: "Burgers & Snacks", price: 890, cost: 380, unit: "pc", min: 10, target: 40, weight: 9, supplier: "Kilang Roti Bangi Sdn Bhd", restockEvery: 3, aliases: ["beef burger", "burger daging", "burger special daging"], description: "Ramly-style beef burger with egg and special sauce." },
  { key: "bga", name: "Burger Ayam", sku: "BGA-001", cat: "Burgers & Snacks", price: 750, cost: 320, unit: "pc", min: 10, target: 35, weight: 6, supplier: "Kilang Roti Bangi Sdn Bhd", restockEvery: 3, aliases: ["chicken burger"], description: "Chicken patty burger with lettuce and mayo." },
  { key: "tea", name: "Teh Ais", sku: "TEA-001", cat: "Drinks", price: 300, cost: 90, unit: "cup", min: 20, target: 120, weight: 14, supplier: "Borong Minuman Jaya Sdn Bhd", restockEvery: 4, aliases: ["teh o ais", "iced tea", "teh ice", "teh peng"], description: "Iced milk tea." },
  { key: "ttk", name: "Teh Tarik", sku: "TTK-001", cat: "Drinks", price: 280, cost: 80, unit: "cup", min: 20, target: 100, weight: 9, supplier: "Borong Minuman Jaya Sdn Bhd", restockEvery: 4, aliases: ["teh panas", "hot tea"], description: "Hot pulled milk tea." },
  { key: "mlo", name: "Milo Ais", sku: "MLO-001", cat: "Drinks", price: 350, cost: 110, unit: "cup", min: 15, target: 80, weight: 7, supplier: "Borong Minuman Jaya Sdn Bhd", restockEvery: 4, aliases: ["iced milo", "milo ice", "milo"], description: "Iced chocolate malt drink." },
  { key: "ccl", name: "Coca-Cola (Can)", sku: "CCL-001", cat: "Drinks", price: 280, cost: 140, unit: "can", min: 24, target: 120, weight: 6, supplier: "Borong Minuman Jaya Sdn Bhd", restockEvery: 7, aliases: ["coke", "coca cola", "cola"], description: "Coca-Cola 320ml can." },
  { key: "mnw", name: "Mineral Water", sku: "MNW-001", cat: "Drinks", price: 150, cost: 50, unit: "bottle", min: 24, target: 120, weight: 6, supplier: "Borong Minuman Jaya Sdn Bhd", restockEvery: 7, aliases: ["air mineral", "water", "spritzer"], description: "500ml mineral water." },
  { key: "klp", name: "Kuih Lapis (Box of 6)", sku: "KLP-001", cat: "Kuih & Desserts", price: 1200, cost: null, unit: "box", min: 5, target: 18, weight: 3, supplier: "Mak Teh Kuih Muih", restockEvery: 3, aliases: ["kuih lapis", "kueh lapis", "layer cake"], description: "Steamed layered kuih from a neighbourhood maker. Cost not recorded yet." },
];

const CUSTOMERS = [
  { name: "Ahmad Faizal", phone: "012-345 6789", address: "No 8, Jalan Bukit 3, Taman Bukit Kajang, 43000 Kajang" },
  { name: "Siti Aminah", phone: "013-221 4455", address: "Blok C-3-12, Pangsapuri Seri Bangi, 43650 Bandar Baru Bangi" },
  { name: "Tan Mei Ling", phone: "016-778 9012", address: "22, Jalan Semenyih Sentral 2, 43500 Semenyih" },
  { name: "Rajesh Kumar", phone: "017-889 2341", address: "5, Lorong Sungai Chua 4, 43000 Kajang" },
  { name: "Nurul Huda", phone: "019-334 5566", address: "Presint 9, 62250 Putrajaya" },
  { name: "Farid Hakim", phone: "011-2345 6780", address: "18, Jalan Cheras Perdana 3, 43200 Cheras" },
  { name: "Aisyah Rahman", phone: "012-998 1122", address: "No 3, Jalan 9/2, Seksyen 9, 43650 Bandar Baru Bangi" },
  { name: "Lim Wei Jie", phone: "016-552 0098", address: "Unit 7-2, Kajang Square, 43000 Kajang" },
  { name: "Kavitha Devi", phone: "014-667 3321", address: "12, Jalan Mewah 5, Taman Mewah, 43000 Kajang" },
  { name: "Hafiz Azman", phone: "013-778 6654", address: "30, Jalan Saujana Impian 2/5, 43000 Kajang" },
  { name: "Zulaikha Ismail", phone: "019-221 8877", address: "Blok A-5-3, Residensi Sungai Long, 43000 Kajang" },
  { name: "Pejabat Tanah Kajang (En. Roslan)", phone: "03-8736 1234", address: "Pejabat Daerah dan Tanah Hulu Langat, 43000 Kajang" },
  { name: "Daniel Wong", phone: "012-443 9087", address: "9, Jalan Prima Saujana 1, 43000 Kajang" },
  { name: "Priya Nair", phone: "017-334 1290", address: "15, Jalan Reko Sentral, 43000 Kajang" },
];

type SeedEvent = { at: string; run: () => void };

/**
 * Builds a realistic ~90 day history by replaying the real services in chronological order, so every stock
 * movement, cost, invoice and payment is consistent with the business rules.
 */
export function createDemoDatabase(now: Date = new Date(), seed = 20261031): Database {
  const rng = createRng(seed);
  let counter = 1;
  const ctx: Ctx = { now, id: (prefix) => `${prefix}_${seed.toString(36)}${(counter++).toString(36).padStart(5, "0")}` };
  const db = createEmptyDatabase(now);
  const today = todayBusinessDate(now);
  const startDate = addDays(today, -90);
  const startIso = businessDateTimeToIso(startDate, 7, 0);
  ctx.now = new Date(startIso);
  db.business.createdAt = startIso;

  // Catalogue
  const catIds = new Map<string, string>();
  for (const name of [...new Set(PRODUCTS.map((p) => p.cat))]) {
    const id = ctx.id("cat");
    catIds.set(name, id);
    db.categories.push({ id, businessId: db.business.id, name });
  }
  const byKey = new Map<string, Product>();
  for (const s of PRODUCTS) {
    const p: Product = {
      id: ctx.id("prd"),
      businessId: db.business.id,
      name: s.name,
      sku: s.sku,
      categoryId: catIds.get(s.cat) ?? null,
      description: s.description,
      costSen: s.cost,
      priceSen: s.price,
      stock: 0,
      minStock: s.min,
      unit: s.unit,
      imageDataUrl: null,
      aliases: s.aliases,
      archived: false,
      createdAt: startIso,
      updatedAt: startIso,
    };
    db.products.push(p);
    byKey.set(s.key, p);
  }
  for (const c of CUSTOMERS) {
    db.customers.push({ id: ctx.id("cus"), businessId: db.business.id, name: c.name, phone: c.phone, email: "", address: c.address, notes: "", createdAt: startIso });
  }
  for (const name of [...new Set(PRODUCTS.map((p) => p.supplier))]) {
    db.suppliers.push({ id: ctx.id("sup"), businessId: db.business.id, name, phone: "", address: "Kajang, Selangor", createdAt: startIso });
  }

  const events: SeedEvent[] = [];
  const at = (date: string, h: number, m: number) => businessDateTimeToIso(date, h, m);
  const nowIso = now.toISOString();
  const push = (iso: string, run: () => void) => {
    if (iso < nowIso) events.push({ at: iso, run });
  };

  // Supplier unit cost drifts slightly over time (shows weighted-average costing).
  const costOn = (s: ProductSeed, day: number) => (s.cost === null ? null : Math.round(s.cost * (1 + (day > 45 ? 0.04 : 0))));

  // Restocking
  for (let day = 0; day <= 90; day++) {
    const date = addDays(startDate, day);
    const groups = new Map<string, ProductSeed[]>();
    for (const s of PRODUCTS) {
      if (day % s.restockEvery !== 0) continue;
      // Leave a few products running low at the end of the demo window.
      if (s.key === "nla" && day >= 83) continue;
      if (s.key === "ccl" && day >= 63) continue;
      if (s.key === "klp" && day >= 84) continue;
      groups.set(s.supplier, [...(groups.get(s.supplier) ?? []), s]);
    }
    for (const [supplier, list] of groups) {
      push(at(date, 7, 0), () => {
        const costed = list.filter((s) => s.cost !== null);
        const items = costed
          .map((s) => ({ s, p: byKey.get(s.key)! }))
          .map(({ s, p }) => ({ productId: p.id, quantity: Math.max(0, s.target - p.stock), unitCostSen: costOn(s, day)! }))
          .filter((i) => i.quantity > 0);
        if (items.length) {
          createInventoryPurchase(db, ctx, {
            supplierName: supplier,
            date,
            description: `Stock purchase from ${supplier}`,
            receiptImage: null,
            notes: "",
            items,
          });
        }
        // Items with unknown cost are received as opening/adjustment stock without a cost.
        for (const s of list.filter((x) => x.cost === null)) {
          const p = byKey.get(s.key)!;
          const qty = s.target - p.stock;
          if (qty > 0) {
            applyMovement(db, ctx, {
              productId: p.id,
              type: day === 0 ? "opening" : "adjustment",
              quantity: qty,
              unitCostSen: null,
              referenceType: "manual",
              idempotencyKey: `seed-restock:${p.id}:${day}`,
              note: `Received from ${supplier} (cost not recorded)`,
            });
          }
        }
      });
    }
  }

  // Orders
  const weighted: ProductSeed[] = PRODUCTS.flatMap((s) => Array.from({ length: s.weight }, () => s));
  const sources: OrderSource[] = ["manual", "manual", "paste", "paste", "screenshot", "voice"];
  for (let day = 1; day <= 90; day++) {
    const date = addDays(startDate, day);
    const daysAgo = 90 - day;
    const dow = dayOfWeek(date);
    const weekend = dow === 0 || dow === 6;
    const base = 4 + Math.round((day / 90) * 3) + (weekend ? 2 : 0);
    const count = Math.max(2, base + rng.int(-2, 2));
    for (let n = 0; n < count; n++) {
      const hour = rng.int(8, 19);
      const minute = rng.int(0, 59);
      const createdAt = at(date, hour, minute);
      const known = rng.chance(0.72);
      const cust = known ? rng.pick(CUSTOMERS) : null;
      const isOffice = cust?.name.startsWith("Pejabat") ?? false;
      const lines = new Map<string, number>();
      const lineCount = isOffice ? rng.int(3, 4) : rng.int(1, 3);
      for (let l = 0; l < lineCount; l++) {
        const s = rng.pick(weighted);
        lines.set(s.key, (lines.get(s.key) ?? 0) + (isOffice ? rng.int(5, 12) : rng.int(1, 4)));
      }
      const delivery = Boolean(cust) && rng.chance(0.45);
      const discount = rng.chance(0.1) ? rng.pick([100, 200, 300]) : 0;
      const source = rng.pick(sources);
      const ref: { id?: string } = {};
      push(createdAt, () => {
        ctx.now = new Date(createdAt);
        const items = [...lines].map(([key, qty]) => {
          const p = byKey.get(key)!;
          return { productId: p.id, name: p.name, quantity: qty, unitPriceSen: p.priceSen };
        });
        const subtotal = items.reduce((a, i) => a + i.quantity * i.unitPriceSen, 0);
        const o = createOrder(
          db,
          ctx,
          {
            customerId: null,
            customer: { name: cust?.name ?? "", phone: cust?.phone ?? "", address: delivery ? cust!.address : "" },
            items,
            discountSen: Math.min(discount, subtotal),
            deliveryChargeSen: delivery ? rng.pick([300, 400, 500]) : 0,
            deliveryDate: date,
            deliveryAddress: delivery ? cust!.address : "",
            notes: rng.chance(0.15) ? rng.pick(["Kurang pedas", "Sambal asing", "No ice for drinks", "Call when arrive", "Extra sambal please"]) : "",
            source,
          },
          "pending",
        );
        ref.id = o.id;
      });

      // Lifecycle
      const confirmAt = at(date, hour, Math.min(59, minute + rng.int(3, 15)));
      const completeAt = at(date, Math.min(21, hour + rng.int(1, 2)), rng.int(0, 59));
      const recent = daysAgo <= 1;
      const roll = rng.next();
      const run = (iso: string, fn: (id: string) => void) =>
        push(iso, () => {
          if (!ref.id) return;
          ctx.now = new Date(iso);
          fn(ref.id);
        });
      const tryConfirm = (id: string) => {
        const order = db.orders.find((o) => o.id === id)!;
        if (checkFulfilment(db, order).length === 0) transitionOrder(db, ctx, id, "confirmed");
        else {
          order.notes = [order.notes, "Cancelled: item out of stock"].filter(Boolean).join(". ");
          transitionOrder(db, ctx, id, "cancelled");
        }
      };
      const isConfirmed = (id: string) => db.orders.find((o) => o.id === id)?.status === "confirmed";

      if (recent) {
        if (roll < 0.25) {
          /* stays pending */
        } else if (roll < 0.33) {
          run(createdAt, (id) => transitionOrder(db, ctx, id, "draft"));
        } else if (roll < 0.5) run(confirmAt, tryConfirm);
        else if (roll < 0.62) {
          run(confirmAt, tryConfirm);
          run(completeAt, (id) => isConfirmed(id) && transitionOrder(db, ctx, id, "processing"));
        } else {
          run(confirmAt, tryConfirm);
          run(completeAt, (id) => isConfirmed(id) && transitionOrder(db, ctx, id, "completed"));
        }
      } else if (roll < 0.03) {
        run(confirmAt, (id) => transitionOrder(db, ctx, id, "cancelled"));
      } else if (roll < 0.06) {
        run(confirmAt, tryConfirm);
        run(completeAt, (id) => isConfirmed(id) && transitionOrder(db, ctx, id, "cancelled"));
      } else {
        run(confirmAt, tryConfirm);
        run(completeAt, (id) => {
          if (!isConfirmed(id)) return;
          transitionOrder(db, ctx, id, "completed");
          const order = db.orders.find((o) => o.id === id)!;
          if (order.customerId && daysAgo <= 60 && (isOffice || rng.chance(0.3))) {
            const { invoice } = generateInvoiceFromOrder(db, ctx, id);
            const payRoll = rng.next();
            const paidFully = daysAgo > 14 ? payRoll < 0.9 : payRoll < 0.45;
            const partial = !paidFully && payRoll < (daysAgo > 14 ? 0.95 : 0.65);
            const payDate = addDays(date, rng.int(0, Math.min(daysAgo, 7)));
            const method = rng.pick(["bank_transfer", "duitnow", "cash", "ewallet"] as const);
            if (paidFully || partial) {
              const amount = paidFully ? invoice.totalSen : Math.round(invoice.totalSen / 2);
              push(at(payDate, 20, 30), () => {
                ctx.now = new Date(at(payDate, 20, 30));
                recordPayment(db, ctx, invoice.id, { amountSen: amount, date: payDate, method, reference: method === "cash" ? "" : `TRX${rng.int(100000, 999999)}` });
              });
            }
          }
        });
      }
    }
  }

  // Operating expenses
  for (let day = 0; day <= 90; day++) {
    const date = addDays(startDate, day);
    const dom = Number(date.slice(8, 10));
    const add = (category: Parameters<typeof createExpense>[2]["category"], description: string, amountSen: number, supplierName = "", notes = "") =>
      push(at(date, 18, 0), () => {
        ctx.now = new Date(at(date, 18, 0));
        createExpense(db, ctx, { category, description, amountSen, date, supplierName, receiptImage: null, notes });
      });
    if (dom === 1) add("rent", "Stall rental — Medan Selera Reko", 90000, "Majlis Perbandaran Kajang");
    if (dom === 28) add("salaries", "Part-time helper wages", 140000, "", "Kak Ros — 20 days");
    if (dom === 6) add("utilities", "TNB electricity bill", 28000 + rng.int(0, 8000), "Tenaga Nasional Berhad");
    if (dom === 8) add("utilities", "Unifi Business fibre", 12900, "TM Unifi");
    if (dom === 9) add("utilities", "Air Selangor water bill", 3500 + rng.int(0, 2000), "Air Selangor");
    if (dow0(date) === 1) add("transport", "Petrol — delivery runs", 5000 + rng.int(0, 3000), "Petronas Kajang");
    if (dom === 3 || dom === 17) add("marketing", "Facebook & Instagram ads", 8000 + rng.int(0, 4000), "Meta Platforms");
    if (dow0(date) === 4) add("other", "Food containers & plastic bags", 6500 + rng.int(0, 3000), "Kedai Plastik Hup Seng");
    if (day === 40) add("equipment", "Chest freezer repair", 38000, "Ah Kow Electrical");
  }

  events.sort((a, b) => a.at.localeCompare(b.at));
  for (const e of events) {
    ctx.now = new Date(e.at);
    e.run();
  }

  // Keep notifications/activity focused on the present.
  ctx.now = now;
  db.notifications = [];
  for (const p of db.products) {
    const status = getStockStatus(p);
    if (status === "in_stock") continue;
    db.notifications.push({
      id: ctx.id("ntf"),
      businessId: db.business.id,
      type: status === "out_of_stock" ? "out_of_stock" : "low_stock",
      message: status === "out_of_stock" ? `${p.name} is out of stock.` : `${p.name} is running low: ${p.stock} ${p.unit} left (minimum ${p.minStock}).`,
      productId: p.id,
      read: false,
      createdAt: new Date(now.getTime() - 3600_000).toISOString(),
    });
  }
  db.activity = db.activity.slice(-80);
  db.seededAt = now.toISOString();
  assertInvariants(db);
  return zDatabase.parse(db);
}

function dow0(date: string) {
  return dayOfWeek(date);
}

