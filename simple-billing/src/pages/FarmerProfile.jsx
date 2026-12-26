import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, newRequestId } from '../api.js';
import { useShop } from '../shop.js';
import { dueMessage, formatDate, productTotals, roundMoney, rupees, today, whatsappLink } from '../../shared/format.js';
import { usePeriod } from '../period.jsx';
import { Entries, Money, ProductTotals } from '../tables.jsx';
import { FarmerDialog, Field, FormDialog, Loading, WhatsAppIcon, useLoad } from '../ui.jsx';
import { emptyDraft } from './NewBill.jsx';

export default function FarmerProfile({ setDraft }) {
  const { id } = useParams();
  const shop = useShop();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(`/farmers/${id}`);
  const { from, to, picker } = usePeriod('all');
  const [editing, setEditing] = useState(false);
  const [paymentId, setPaymentId] = useState(null);
  const [removing, setRemoving] = useState(null);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { farmer } = data;

  const history = data.history.filter((h) => (!from || h.date >= from) && (!to || h.date <= to));
  const bought = roundMoney(history.reduce((sum, h) => sum + h.total, 0));
  const paid = roundMoney(history.reduce((sum, h) => sum + h.paid, 0));

  function newBill() {
    // Keep a half-made bill for this farmer; never carry products over from another farmer's.
    setDraft((d) => (d.farmerId === farmer._id ? d : { ...emptyDraft(), farmerId: farmer._id }));
    navigate('/bill');
  }

  return (
    <>
      <div className="profile-top">
        <div>
          <h1>{farmer.name}</h1>
          <p className="contact">
            {farmer.address}{farmer.acres ? `, ${farmer.acres} ${farmer.acres === 1 ? 'acre' : 'acres'}` : ''}<br />
            <a href={`tel:+91${farmer.mobile}`}>{farmer.mobile}</a>
            <button type="button" className="link" onClick={() => setEditing(true)}>Edit details</button>
          </p>
        </div>
        <div className="balance-row">
          <Money label="Balance due" value={farmer.due} tone={farmer.due > 0 ? 'due' : 'clear'} />
          <a className="btn whatsapp icon" href={whatsappLink(farmer.mobile, dueMessage(farmer, shop))} target="_blank" rel="noreferrer" aria-label="Send balance on WhatsApp" title="Send balance on WhatsApp"><WhatsAppIcon /></a>
        </div>
        <div className="actions">
          {farmer.due > 0 && <button type="button" className="btn" onClick={() => setPaymentId(newRequestId())}>Add payment</button>}
          <button type="button" className="btn primary" onClick={newBill}>New bill</button>
        </div>
      </div>

      {picker}
      <section className="totals" aria-label="Totals for this period">
        <Money label="Bought" value={bought} />
        <Money label="Paid" value={paid} tone="clear" />
        {farmer.acres > 0 && <Money label="Bought per acre" value={Math.round(bought / farmer.acres)} />}
      </section>

      <div className="split">
        <section>
          <h2>History</h2>
          <Entries key={`${from}${to}`} entries={history} onRemove={setRemoving} />
        </section>
        <section>
          <h2>Products bought</h2>
          <ProductTotals products={productTotals(history)} />
        </section>
      </div>

      {editing && <FarmerDialog farmer={farmer} onClose={() => setEditing(false)} onSaved={reload} />}
      {paymentId && (
        <FormDialog
          title="Add payment" saveLabel="Save payment" onClose={() => setPaymentId(null)}
          onSave={async (values) => { await api.post(`/farmers/${id}/payments`, { requestId: paymentId, ...values }); reload(); }}
        >
          <p>{farmer.name} owes {rupees(farmer.due)}.</p>
          <Field label="Amount received (₹)" name="amount" type="number" inputMode="decimal" min="0" step="0.01" autoFocus />
          <Field label="Date" name="date" type="date" max={today()} defaultValue={today()} />
        </FormDialog>
      )}
      {removing && (
        <FormDialog title="Remove this payment?" saveLabel="Remove payment" onClose={() => setRemoving(null)} onSave={async () => { await api.remove(`/payments/${removing._id}`); reload(); }}>
          <p>{rupees(removing.paid)} received on {formatDate(removing.date)} will be added back to the balance. This cannot be undone.</p>
        </FormDialog>
      )}
    </>
  );
}
