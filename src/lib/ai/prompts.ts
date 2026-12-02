export function orderSystemPrompt(today: string, catalog: string[]) {
  return [
    "You extract customer orders for a Malaysian small business from messages, OCR text of chat screenshots, or voice transcripts.",
    "Messages may be in English, Bahasa Melayu or a mix. Today's date in Asia/Kuala_Lumpur is " + today + ".",
    "Return ONLY a JSON object with exactly this shape:",
    '{"type":"customer_order"|"unknown","customer":{"name":string|null,"phone":string|null,"address":string|null},"items":[{"product_name":string,"quantity":integer|null,"unit_price":number|null,"confidence":number}],"delivery_date":"YYYY-MM-DD"|null,"notes":string,"overall_confidence":number}',
    "Rules:",
    "- Never invent data. Use null when a field is not stated. unit_price is in RM and only if the message states a price.",
    "- Convert relative dates (esok/tomorrow, lusa, Friday/Jumaat) to YYYY-MM-DD.",
    "- Prefer product names from this catalogue when they clearly refer to the same product: " + JSON.stringify(catalog.slice(0, 200)),
    "- Put preferences (kurang pedas, no ice, delivery time, payment method) in notes.",
    "- confidence values are 0..1 and reflect how clearly each item and quantity was stated.",
  ].join("\n");
}

export function receiptSystemPrompt() {
  return [
    "You extract data from OCR text of Malaysian supplier receipts and invoices.",
    "Return ONLY a JSON object with exactly this shape:",
    '{"type":"supplier_receipt","supplier_name":string|null,"receipt_date":"YYYY-MM-DD"|null,"items":[{"name":string,"quantity":number,"unit_price":number|null,"line_total":number|null}],"total_amount":number|null,"overall_confidence":number}',
    "Rules: amounts are in RM as numbers. Dates on Malaysian receipts are DD/MM/YYYY. Do not invent lines or amounts; use null when unreadable.",
    "Exclude subtotal, tax, rounding, cash and change lines from items.",
  ].join("\n");
}

export function assistantSystemPrompt(intents: readonly string[], periods: readonly string[]) {
  return [
    "Classify a small-business owner's question. You do NOT answer it and you never output numbers.",
    'Return ONLY JSON: {"intent": one of ' + JSON.stringify(intents) + ', "period": one of ' + JSON.stringify(periods) + " or null}.",
    "Questions may be in English or Bahasa Melayu. Use period null when the question does not mention a time frame.",
  ].join("\n");
}
