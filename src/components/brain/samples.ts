"use client";

import { addDays, formatDate, todayBusinessDate } from "@/lib/domain/dates";

export const SAMPLE_MESSAGES = [
  {
    label: "English order",
    text: "Hi, I want to order 3 nasi lemak ayam and 2 teh ais for tomorrow. Deliver to Kajang.",
  },
  {
    label: "Bahasa Melayu",
    text: "Salam kak, nak order 10 nasi lemak biasa dan 10 teh tarik untuk meeting esok pukul 8 pagi. Hantar ke Pejabat Tanah Kajang. Nama: Roslan 03-8736 1234",
  },
  {
    label: "Unknown item",
    text: "Hello boss, 2 burger special, 1 roti john and 3 milo ais please. Self pickup at 6pm. Thanks, Daniel",
  },
];

export const SAMPLE_VOICE = "Customer Ahmad ordered five burgers and three Coca-Cola. Please create the order.";

function canvasToFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(new File([b], name, { type: "image/png" })) : reject(new Error("Could not create image"))), "image/png"),
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws a WhatsApp-style chat screenshot so the real OCR pipeline can be demonstrated without a phone. */
export async function makeSampleScreenshot(): Promise<File> {
  const lines = ["Salam kak, nak order untuk esok", "2x Nasi Lemak Ayam", "1 Mee Goreng Mamak", "3 teh ais kurang manis", "Hantar ke Bangi pukul 12 tengahari ya"];
  const W = 900;
  const H = 230 + lines.length * 110;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#efe7de";
  ctx.fillRect(0, 0, W, H);
  // Light-theme chat header (dark text on light grey reads reliably with OCR).
  ctx.fillStyle = "#f0f2f5";
  ctx.fillRect(0, 0, W, 150);
  ctx.fillStyle = "#111b21";
  ctx.font = "bold 40px Arial, sans-serif";
  ctx.fillText("Aisyah Rahman", 120, 70);
  ctx.font = "28px Arial, sans-serif";
  ctx.fillText("+60 12-998 1122", 120, 115);
  ctx.beginPath();
  ctx.arc(60, 75, 36, 0, Math.PI * 2);
  ctx.fillStyle = "#cfd8dc";
  ctx.fill();
  let y = 200;
  ctx.font = "34px Arial, sans-serif";
  for (const line of lines) {
    const w = ctx.measureText(line).width + 60;
    roundRect(ctx, 30, y, Math.min(w, W - 60), 84, 18);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.fillStyle = "#111b21";
    ctx.fillText(line, 60, y + 54);
    y += 110;
  }
  return canvasToFile(canvas, "sample-whatsapp-order.png");
}

/** Draws a supplier receipt (thermal-printer style). */
export async function makeSampleReceipt(): Promise<File> {
  const date = formatDate(addDays(todayBusinessDate(), -1));
  const rows: [string, string][] = [
    ["BORONG MINUMAN JAYA SDN BHD", ""],
    ["No 8, Jalan Industri 2, 43000 Kajang", ""],
    ["Tel: 03-8734 5678", ""],
    [`Date: ${date}`, ""],
    ["Receipt No: BMJ-20481", ""],
    ["", ""],
    ["Coca-Cola 320ml  48 x 1.45", "69.60"],
    ["Mineral Water 500ml  48 x 0.52", "24.96"],
    ["Plastic Cups 50pcs  2 x 6.50", "13.00"],
    ["", ""],
    ["TOTAL", "RM 107.56"],
    ["CASH", "RM 110.00"],
    ["CHANGE", "RM 2.44"],
    ["", ""],
    ["Thank you, come again", ""],
  ];
  const W = 820;
  const H = 120 + rows.length * 56;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#111111";
  let y = 80;
  rows.forEach(([left, right], i) => {
    ctx.font = i === 0 ? "bold 34px 'Courier New', monospace" : "30px 'Courier New', monospace";
    ctx.fillText(left, 50, y);
    if (right) {
      const w = ctx.measureText(right).width;
      ctx.fillText(right, W - 50 - w, y);
    }
    y += 56;
  });
  return canvasToFile(canvas, "sample-supplier-receipt.png");
}
