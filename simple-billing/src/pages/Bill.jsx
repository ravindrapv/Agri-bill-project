import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useShop } from '../shop.js';
import { billMessage, formatDate, quantityLabel, rupees, today, whatsappLink } from '../../shared/format.js';
import { FormDialog, Loading, WhatsAppIcon, useLoad } from '../ui.jsx';

export default function Bill() {
  const { id } = useParams();
  const shop = useShop();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const { data: bill, error, reload } = useLoad(`/bills/${id}`);
  if (!bill) return <Loading error={error} onRetry={reload} />;

  return (
    <>
      <article className="memo">
        <header>
          <h1>{shop.name}</h1>
          {shop.address && <p>{shop.address}</p>}
          {shop.phone && <p>Phone: {shop.phone}</p>}
        </header>
        <div className="memo-meta">
          <div><b>{bill.farmer.name}</b><br />{bill.farmer.address}<br />{bill.farmer.mobile}</div>
          <div>Bill No. <b>{bill.number}</b><br />{formatDate(bill.date)}{bill.paperNo && <><br />Paper bill {bill.paperNo}</>}</div>
        </div>
        <table>
          <thead><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            {bill.items.map((i) => (
              <tr key={i.productId}><td>{i.name}</td><td>{quantityLabel(i)}</td><td>{rupees(i.price)}</td><td>{rupees(i.total)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="grand"><th colSpan="3">Bill total</th><td>{rupees(bill.total)}</td></tr>
            <tr><th colSpan="3">Paid now</th><td>{rupees(bill.paidNow)}</td></tr>
            {bill.interest.map((i) => <tr key={i._id}><th colSpan="3">Interest up to {formatDate(i.date)}</th><td>{rupees(i.amount)}</td></tr>)}
            <tr className="balance"><th colSpan="3">Total balance due on {formatDate(today())}</th><td>{rupees(bill.dueNow)}</td></tr>
          </tfoot>
        </table>
      </article>

      <div className="after-bill">
        <a className="btn whatsapp wide" href={whatsappLink(bill.farmer.mobile, billMessage(bill, shop))} target="_blank" rel="noreferrer">
          <WhatsAppIcon /> Send on WhatsApp
        </a>
        <button type="button" className="btn" onClick={() => window.print()}>Print or save PDF</button>
        <Link className="btn" to={`/farmers/${bill.farmerId}`}>See history</Link>
        <Link className="btn wide" to="/bill">Make another bill</Link>
        <button type="button" className="link wide" onClick={() => setRemoving(true)}>Remove this bill</button>
      </div>

      {removing && (
        <FormDialog title={`Remove Bill No. ${bill.number}?`} saveLabel="Remove bill" onClose={() => setRemoving(false)} onSave={async () => { await api.remove(`/bills/${bill._id}`); navigate(`/farmers/${bill.farmerId}`, { replace: true }); }}>
          <p>Use this when the bill was entered wrongly. It is taken off {bill.farmer.name}’s balance and history, and cannot be undone.</p>
        </FormDialog>
      )}
    </>
  );
}
