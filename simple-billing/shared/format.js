// Used by both the server and the screens, so amounts are always worked out the same way.

// "|| 0" turns a leftover -0 into 0, which would otherwise print as "-₹0".
export const roundMoney = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100 || 0;

export const lineTotal = (price, quantity) => roundMoney((Number(price) || 0) * (Number(quantity) || 0));

export const billTotal = (items) => roundMoney(items.reduce((sum, i) => sum + lineTotal(i.price, i.quantity), 0));

export const rupees = (n) =>
  '₹' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: Number.isInteger(roundMoney(n)) ? 0 : 2, maximumFractionDigits: 2 }).format(roundMoney(n));

export const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Returns the 10-digit mobile number, or null when it is not a valid Indian mobile. */
export function normaliseMobile(input) {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Today in India as YYYY-MM-DD, whatever time zone the server or computer is set to. */
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** "₹2.35 lakh" for big amounts, or an empty string below one lakh. */
export function inLakhs(n) {
  if (n >= 1e7) return `₹${roundMoney(n / 1e7)} crore`;
  return n >= 1e5 ? `₹${roundMoney(n / 1e5)} lakh` : '';
}

export const plainNumber = (n) => new Intl.NumberFormat('en-IN').format(n);

export const quantityLabel = (item) => [plainNumber(item.quantity), item.unit].filter(Boolean).join(' ');

export function billMessage(bill, shop) {
  const lines = [
    `*${shop.name}*`,
    `Bill No. ${bill.number}, ${formatDate(bill.date)}`,
    `Name: ${bill.farmer.name}`,
    '',
    ...bill.items.map((i, n) => `${n + 1}. ${i.name}: ${quantityLabel(i)} x ${rupees(i.price)} = ${rupees(i.total)}`),
    '',
    `*Bill total: ${rupees(bill.total)}*`,
    `Paid now: ${rupees(bill.paidNow)}`,
  ];
  for (const i of bill.interest ?? []) lines.push(`Interest up to ${formatDate(i.date)}: ${rupees(i.amount)}`);
  lines.push(`*Total balance due on ${formatDate(today())}: ${rupees(bill.dueNow)}*`);
  if (shop.phone) lines.push('', `Phone: ${shop.phone}`);
  return lines.join('\n');
}

export function dueMessage(farmer, shop) {
  return [
    `*${shop.name}*`,
    `Hello ${farmer.name},`,
    farmer.due > 0 ? `Your balance due is *${rupees(farmer.due)}*.` : 'You have no balance due. Thank you.',
    ...(shop.phone ? ['', `Phone: ${shop.phone}`] : []),
  ].join('\n');
}

/** Opens WhatsApp on the farmer's chat with the message typed in. Nothing is sent until the person presses send. */
export const whatsappLink = (mobile, message) => `https://wa.me/91${mobile}?text=${encodeURIComponent(message)}`;

/** Adds up each product over many bills: 5 packs one week and 3 the next show as 8 packs. */
export function productTotals(bills) {
  const totals = new Map();
  for (const { items = [] } of bills) {
    for (const i of items) {
      const key = `${i.name.toLowerCase()}|${i.unit}`;
      const row = totals.get(key) ?? { key, name: i.name, unit: i.unit, quantity: 0, total: 0 };
      row.quantity = roundMoney(row.quantity + i.quantity);
      row.total = roundMoney(row.total + i.total);
      totals.set(key, row);
    }
  }
  return [...totals.values()].sort((a, b) => b.total - a.total);
}
