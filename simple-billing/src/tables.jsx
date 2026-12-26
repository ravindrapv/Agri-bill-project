import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { Loading } from './ui.jsx';
import { isNew } from '../shared/interest.js';
import { formatDate, inLakhs, quantityLabel, rupees } from '../shared/format.js';

export const Money = ({ label, value, tone }) => (
  <div className="money">
    <span>{label}</span>
    <strong className={tone}>{rupees(value)}</strong>
    {inLakhs(value) && <small>{inLakhs(value)}</small>}
  </div>
);

export function ProductTotals({ products }) {
  if (!products.length) return <p className="note">No products bought in this period.</p>;
  return (
    <table className="data">
      <thead><tr><th>Product</th><th>Quantity</th><th>Amount</th></tr></thead>
      <tbody>{products.map((p) => <tr key={p.key}><td>{p.name}</td><td>{quantityLabel(p)}</td><td>{rupees(p.total)}</td></tr>)}</tbody>
    </table>
  );
}

/** The dashboard's list for the whole shop, fetched a page at a time because it can run to thousands. */
export function ShopEntries({ from, to }) {
  const [state, setState] = useState({ entries: [], more: false, loading: true, error: '' });
  const load = (skip) => {
    let current = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    api.get(`/entries?from=${from}&to=${to}&skip=${skip}`).then(
      (page) => current && setState((s) => {
        const have = new Set(skip ? s.entries.map((e) => e._id) : []);
        return { entries: [...(skip ? s.entries : []), ...page.entries.filter((e) => !have.has(e._id))], more: page.more, loading: false, error: '' };
      }),
      (e) => current && setState((s) => ({ ...s, loading: false, error: e.message })),
    );
    return () => { current = false; };
  };
  useEffect(() => load(0), [from, to]);

  if (!state.entries.length && (state.loading || state.error)) return <Loading error={state.error} onRetry={() => load(0)} />;
  return (
    <>
      <Entries entries={state.entries} showFarmer all />
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.more && <button type="button" className="btn" disabled={state.loading} onClick={() => load(state.entries.length)}>{state.loading ? 'Loading…' : 'Show more'}</button>}
    </>
  );
}

function EntryDetails({ entry: h }) {
  if (h.type === 'payment') return <span className="clear">Payment received</span>;
  if (h.type === 'interest') {
    return (
      <>
        <span>Interest added</span>
        <small>{h.label}: {h.rate}% a month on {rupees(h.principal)}, {h.compound ? 'compound' : 'simple'}, from {formatDate(h.from)}</small>
      </>
    );
  }
  return (
    <>
      {isNew(h.date) && <span className="tags"><span className="tag new">New</span></span>}
      <Link to={`/bills/${h._id}`}>Bill No. {h.number}</Link>
      {h.paperNo && <small>Paper bill {h.paperNo}</small>}
      <p>{h.items.map((i) => `${i.name} (${quantityLabel(i)})`).join(', ')}</p>
      {h.paid > 0 && <p className="clear">Paid {rupees(h.paid)}</p>}
    </>
  );
}

/** Bills, interest and payments, latest first. Shows the farmer's name on the dashboard and the balance on a profile. */
export function Entries({ entries, showFarmer, onRemove, all }) {
  const [limit, setLimit] = useState(all ? Infinity : 20);
  if (!entries.length) return <p className="note">No bills or payments in this period.</p>;
  return (
    <>
      <ol className="ledger">
        {entries.slice(0, limit).map((h) => (
          <li key={h._id}>
            <time dateTime={h.date}>{formatDate(h.date)}</time>
            <div>
              {showFarmer && <Link className="who" to={`/farmers/${h.farmerId}`}>{h.farmerName}</Link>}
              <EntryDetails entry={h} />
            </div>
            <div className="figures">
              <b className={h.type === 'payment' ? 'clear' : undefined}>{h.type === 'payment' ? `− ${rupees(h.paid)}` : rupees(h.total)}</b>
              {h.balance !== undefined && <small>Balance {rupees(h.balance)}</small>}
              {onRemove && h.type !== 'bill' && <button type="button" className="link" onClick={() => onRemove(h)}>Remove</button>}
            </div>
          </li>
        ))}
      </ol>
      {entries.length > limit && <button type="button" className="btn" onClick={() => setLimit((n) => n + 50)}>Show more ({entries.length - limit} left)</button>}
    </>
  );
}
