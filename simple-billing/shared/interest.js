import { roundMoney, today } from './format.js';

const DAY = 864e5;
const parse = (day) => new Date(`${day}T00:00:00Z`);

/** Moves a YYYY-MM-DD day by whole months. 31 January plus one month is the last day of February. */
export function addMonths(day, months) {
  const d = parse(day);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0));
  last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

/** Whole months and left-over days between two days. */
export function monthsAndDays(from, to) {
  let months = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
  if (addMonths(from, months) > to) months -= 1;
  return { months, days: Math.round((parse(to) - parse(addMonths(from, months))) / DAY) };
}

/**
 * Interest to the nearest rupee. `rate` is percent a month, so 2 means ₹2 on every ₹100 each month.
 * Compound adds each full month's interest to the amount; left-over days count as a part of a 30-day month.
 */
export function interestFor({ principal, rate, from, to, compound }) {
  const { months, days } = monthsAndDays(from, to);
  const r = rate / 100;
  const part = Math.min(days / 30, 1);
  const growth = compound ? (1 + r) ** months * (1 + r * part) - 1 : r * (months + part);
  return Math.round(roundMoney(principal * growth));
}

/** Bought within the last month. */
export const isNew = (day) => Boolean(day) && day >= addMonths(today(), -1);

/**
 * What is still unpaid on each bill, oldest first, taking later payments as clearing the oldest amounts first.
 * `history` is a farmer's bills, interest and payments, latest first.
 */
export function unpaidBills(history) {
  let paid = history.filter((h) => h.type === 'payment').reduce((sum, h) => sum + h.paid, 0);
  const open = [];
  for (const h of [...history].reverse().filter((e) => e.type !== 'payment')) {
    const owed = roundMoney(h.total - h.paid);
    const cleared = Math.min(owed, paid);
    paid = roundMoney(paid - cleared);
    if (h.type === 'bill' && owed > cleared) open.push({ ...h, unpaid: roundMoney(owed - cleared) });
  }
  return open;
}
