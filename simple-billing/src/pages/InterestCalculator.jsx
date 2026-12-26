import { useState } from 'react';
import { api, newRequestId } from '../api.js';
import { formatDate, roundMoney, rupees, today } from '../../shared/format.js';
import { interestFor, monthsAndDays, unpaidBills } from '../../shared/interest.js';
import { Field } from '../ui.jsx';

const count = (n, word) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');

/** Everything interest can be charged on: the whole balance, or one product on a bill that is not paid off. */
function choicesFrom(farmer, history) {
  const open = unpaidBills(history);
  const added = history.filter((h) => h.type === 'interest'); // latest first
  const startAfter = (billId, productId, day) => added.find((i) => i.billId === billId && i.productId === productId)?.date ?? day;
  const oldest = open[0]?.date ?? history.at(-1)?.date ?? today();
  return [
    { key: 'all', label: 'Whole balance', amount: farmer.due, from: startAfter(null, null, oldest) },
    ...open.toReversed().flatMap((b) => b.items.map((i) => ({
      key: `${b._id}/${i.productId}`, billId: b._id, productId: i.productId,
      label: `${i.name}, ${rupees(i.total)}, bill of ${formatDate(b.date)}`,
      amount: Math.min(i.total, b.unpaid, farmer.due),
      billDate: b.date,
      from: startAfter(b._id, i.productId, b.date),
    }))),
  ];
}

export default function InterestCalculator({ farmer, history, onAdded }) {
  const choices = choicesFrom(farmer, history);
  const [chosen, setChosen] = useState('all');
  const [edited, setEdited] = useState({}); // only what the person changed; the rest follows the choice
  const [rate, setRate] = useState('');
  const [to, setTo] = useState(today);
  const [compound, setCompound] = useState(true);
  const [requestId, setRequestId] = useState(newRequestId);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const choice = choices.find((c) => c.key === chosen) ?? choices[0];
  const principal = edited.amount ?? String(choice.amount);
  const from = edited.from ?? choice.from;

  let problem = '';
  if (!(Number(principal) > 0)) problem = 'Enter the amount.';
  else if (Number(principal) > farmer.due) problem = `Only ${rupees(farmer.due)} is due. Interest cannot be on more than that.`;
  else if (!from || !to || from >= to) problem = 'The end date must be after the start date.';
  else if (choice.billDate && from < choice.billDate) problem = `The bill is of ${formatDate(choice.billDate)}. Interest cannot start before that.`;
  else if (to > today()) problem = 'The end date cannot be after today.';
  else if (Number(rate) > 20) problem = 'Interest cannot be over 20% a month.';
  else if (!(Number(rate) > 0)) problem = 'Enter the interest rate to see the amount.';
  const interest = problem ? 0 : interestFor({ principal: roundMoney(principal), rate: roundMoney(rate), from, to, compound });
  const length = problem ? null : monthsAndDays(from, to);

  const change = (set) => (e) => { setMessage(null); set(e.target.value); };

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/farmers/${farmer._id}/interest`, { requestId, billId: choice.billId, productId: choice.productId, principal, rate, from, to, compound });
      setRequestId(newRequestId());
      setEdited({});
      setChosen('all');
      setMessage({ ok: true, text: `${rupees(interest)} interest added to the balance.` });
      onAdded();
    } catch (err) {
      setMessage({ text: err.message });
    }
    setBusy(false);
  }

  return (
    <details className="calculator">
      <summary>Interest calculator</summary>
      <form onSubmit={add} noValidate>
        <div className="field">
          <label htmlFor="interest-on">Interest on</label>
          <select id="interest-on" value={choice.key} onChange={(e) => { setMessage(null); setEdited({}); setChosen(e.target.value); }}>
            {choices.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </div>
        <div className="pair">
          <Field label="Amount (₹)" type="number" inputMode="decimal" min="0" step="0.01" value={principal} onChange={change((amount) => setEdited((x) => ({ ...x, amount })))} />
          <Field label="Interest % a month" type="number" inputMode="decimal" min="0" max="20" step="0.01" placeholder="2" value={rate} onChange={change(setRate)} />
          <Field label="From" type="date" max={today()} value={from} onChange={change((day) => setEdited((x) => ({ ...x, from: day })))} />
          <Field label="To" type="date" max={today()} value={to} onChange={change(setTo)} />
        </div>
        <div className="choice" role="group" aria-label="Kind of interest">
          <button type="button" aria-pressed={compound} onClick={() => { setMessage(null); setCompound(true); }}>Compound</button>
          <button type="button" aria-pressed={!compound} onClick={() => { setMessage(null); setCompound(false); }}>Simple</button>
        </div>
        {problem ? <p className="hint">{problem}</p> : (
          <dl>
            <div><dt>Time</dt><dd>{[count(length.months, 'month'), count(length.days, 'day')].filter(Boolean).join(' ')}</dd></div>
            <div><dt>Interest</dt><dd>{rupees(interest)}</dd></div>
            <div className="grand"><dt>New balance</dt><dd>{rupees(farmer.due + interest)}</dd></div>
          </dl>
        )}
        {message && <p className={message.ok ? 'clear' : 'error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
        <button className="btn primary wide" disabled={busy || Boolean(problem) || interest <= 0}>Add interest to balance</button>
      </form>
    </details>
  );
}
