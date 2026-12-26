import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, newRequestId } from '../api.js';
import { useShop } from '../shop.js';
import { dueMessage, formatDate, quantityLabel, rupees, whatsappLink } from '../../shared/format.js';
import { FarmerDialog, Field, FormDialog, Loading, WhatsAppIcon, useLoad } from '../ui.jsx';
import { emptyDraft } from './NewBill.jsx';

export default function FarmerProfile({ setDraft }) {
  const { id } = useParams();
  const shop = useShop();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(`/farmers/${id}`);
  const [editing, setEditing] = useState(false);
  const [paymentId, setPaymentId] = useState(null);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { farmer, history } = data;

  function newBill() {
    // Keep a half-made bill for this farmer; never carry products over from another farmer's.
    setDraft((d) => (d.farmerId === farmer._id ? d : { ...emptyDraft(), farmerId: farmer._id }));
    navigate('/');
  }

  return (
    <>
      <div className="title-row">
        <h1>{farmer.name}</h1>
        <button type="button" className="link" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <p className="contact">{farmer.address}<br /><a href={`tel:+91${farmer.mobile}`}>{farmer.mobile}</a></p>

      <section className="balance-row">
        <div>
          <span>Balance due</span>
          <strong className={farmer.due > 0 ? 'due' : 'clear'}>{rupees(farmer.due)}</strong>
        </div>
        <a className="btn whatsapp icon" href={whatsappLink(farmer.mobile, dueMessage(farmer, shop))} target="_blank" rel="noreferrer" aria-label="Send balance on WhatsApp" title="Send balance on WhatsApp"><WhatsAppIcon /></a>
      </section>
      <div className="actions">
        {farmer.due > 0 && <button type="button" className="btn" onClick={() => setPaymentId(newRequestId())}>Add payment</button>}
        <button type="button" className="btn primary" onClick={newBill}>New bill</button>
      </div>

      <h2>History</h2>
      {!history.length && <p className="note">Nothing bought yet.</p>}
      <ol className="ledger">
        {history.map((h) => (
          <li key={h._id}>
            <time dateTime={h.date}>{formatDate(h.date)}</time>
            {h.type === 'bill' ? (
              <div>
                <Link to={`/bills/${h._id}`}>Bill No. {h.number}</Link>
                <p>{h.items.map((i) => `${i.name} (${quantityLabel(i)})`).join(', ')}</p>
                {h.paid > 0 && <p className="clear">Paid {rupees(h.paid)}</p>}
              </div>
            ) : <div className="clear">Payment received</div>}
            <div className="figures">
              <b className={h.type === 'payment' ? 'clear' : undefined}>{h.type === 'payment' ? `− ${rupees(h.paid)}` : rupees(h.total)}</b>
              <small>Balance {rupees(h.balance)}</small>
            </div>
          </li>
        ))}
      </ol>

      {editing && <FarmerDialog farmer={farmer} onClose={() => setEditing(false)} onSaved={reload} />}
      {paymentId && (
        <FormDialog
          title="Add payment" saveLabel="Save payment" onClose={() => setPaymentId(null)}
          onSave={async ({ amount }) => { await api.post(`/farmers/${id}/payments`, { requestId: paymentId, amount }); reload(); }}
        >
          <p>{farmer.name} owes {rupees(farmer.due)}.</p>
          <Field label="Amount received (₹)" name="amount" type="number" inputMode="decimal" min="0" step="0.01" autoFocus />
        </FormDialog>
      )}
    </>
  );
}
