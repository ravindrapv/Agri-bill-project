import { useState } from 'react';
import { Link } from 'react-router-dom';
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

/** Bills and payments, latest first. Shows the farmer's name on the dashboard and the balance on a profile. */
export function Entries({ entries, showFarmer, onRemove }) {
  const [limit, setLimit] = useState(20);
  if (!entries.length) return <p className="note">No bills or payments in this period.</p>;
  return (
    <>
      <ol className="ledger">
        {entries.slice(0, limit).map((h) => (
          <li key={h._id}>
            <time dateTime={h.date}>{formatDate(h.date)}</time>
            <div>
              {showFarmer && <Link className="who" to={`/farmers/${h.farmerId}`}>{h.farmerName}</Link>}
              {h.type === 'bill' ? (
                <>
                  <Link to={`/bills/${h._id}`}>Bill No. {h.number}</Link>
                  {h.paperNo && <small>Paper bill {h.paperNo}</small>}
                  <p>{h.items.map((i) => `${i.name} (${quantityLabel(i)})`).join(', ')}</p>
                  {h.paid > 0 && <p className="clear">Paid {rupees(h.paid)}</p>}
                </>
              ) : <span className="clear">Payment received</span>}
            </div>
            <div className="figures">
              <b className={h.type === 'payment' ? 'clear' : undefined}>{h.type === 'payment' ? `− ${rupees(h.paid)}` : rupees(h.total)}</b>
              {h.balance !== undefined && <small>Balance {rupees(h.balance)}</small>}
              {onRemove && h.type === 'payment' && <button type="button" className="link" onClick={() => onRemove(h)}>Remove</button>}
            </div>
          </li>
        ))}
      </ol>
      {entries.length > limit && <button type="button" className="btn" onClick={() => setLimit((n) => n + 50)}>Show more ({entries.length - limit} left)</button>}
    </>
  );
}
