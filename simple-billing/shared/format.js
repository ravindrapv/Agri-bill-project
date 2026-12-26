// Used by both the server and the screens, so amounts are always worked out the same way.

export const roundMoney = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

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

export const quantityLabel = (item) => (item.unit ? `${item.quantity} ${item.unit}` : String(item.quantity));

export function billMessage(bill, shop) {
  const lines = [
    `*${shop.name}*`,
    `Bill No. ${bill.number}, ${formatDate(bill.createdAt)}`,
    `Name: ${bill.farmer.name}`,
    '',
    ...bill.items.map((i, n) => `${n + 1}. ${i.name}: ${quantityLabel(i)} x ${rupees(i.price)} = ${rupees(i.total)}`),
    '',
    `*Bill total: ${rupees(bill.total)}*`,
    `Paid now: ${rupees(bill.paidNow)}`,
  ];
  if (bill.previousDue > 0) lines.push(`Earlier balance: ${rupees(bill.previousDue)}`);
  lines.push(`*Total balance due: ${rupees(bill.dueAfter)}*`);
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
