import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, newRequestId } from '../api.js';
import { useShop } from '../shop.js';
import { dueMessage, formatDate, productTotals, roundMoney, rupees, today, whatsappLink } from '../../shared/format.js';
import { usePeriod } from '../period.jsx';
import { Entries, Money, ProductTotals } from '../tables.jsx';
import { FarmerDialog, Field, FormDialog, Loading, Tags, WhatsAppIcon, useLoad } from '../ui.jsx';
import InterestCalculator from './InterestCalculator.jsx';
import { emptyDraft } from './NewBill.jsx';

function PaymentDialog({ farmer, onSaved, onClose }) {
  const [requestId] = useState(newRequestId);
  const [amount, setAmount] = useState('');
  return (
    <FormDialog
      title="Add payment" saveLabel="Save payment" onClose={onClose}
      onSave={async ({ date }) => { await api.post(`/farmers/${farmer._id}/payments`, { requestId, amount, date }); onSaved(); }}
    >
      <Field label="Amount received (₹)" type="number" inputMode="decimal" min="0" step="0.01" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
      <button type="button" className="btn" aria-pressed={Number(amount) === farmer.due} onClick={() => setAmount(String(farmer.due))}>Full balance, {rupees(farmer.due)}</button>
      <Field label="Date" name="date" type="date" max={today()} defaultValue={today()} />
    </FormDialog>
  );
}

export default function FarmerProfile({ setDraft }) {
  const { id } = useParams();
  const shop = useShop();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(`/farmers/${id}`);
  const { from, to, picker } = usePeriod('all');
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(null);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { farmer } = data;

  const history = data.history.filter((h) => (!from || h.date >= from) && (!to || h.date <= to));
  const bought = roundMoney(history.reduce((sum, h) => sum + (h.type === 'bill' ? h.total : 0), 0));
  const interest = roundMoney(history.reduce((sum, h) => sum + (h.type === 'interest' ? h.total : 0), 0));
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
          <Tags farmer={farmer} />
          <h1>{farmer.name}</h1>
          <p className="contact">
            {farmer.address}{farmer.acres ? `, ${farmer.acres} ${farmer.acres === 1 ? 'acre' : 'acres'}` : ''}<br />
            <a href={`tel:+91${farmer.mobile}`}>{farmer.mobile}</a>
            <button type="button" className="link" onClick={() => setEditing(true)}>Edit details</button>
            {!data.history.length && <button type="button" className="link" onClick={() => setDeleting(true)}>Remove farmer</button>}
          </p>
        </div>
        <div className="balance-row">
          <Money label="Balance due" value={farmer.due} tone={farmer.due > 0 ? 'due' : 'clear'} />
          <a className="btn whatsapp icon" href={whatsappLink(farmer.mobile, dueMessage(farmer, shop))} target="_blank" rel="noreferrer" aria-label="Send balance on WhatsApp" title="Send balance on WhatsApp"><WhatsAppIcon /></a>
        </div>
        <div className="actions">
          {farmer.due > 0 && <button type="button" className="btn" onClick={() => setPaying(true)}>Add payment</button>}
          <button type="button" className="btn primary" onClick={newBill}>New bill</button>
        </div>
      </div>

      {picker}
      <section className="totals" aria-label="Totals for this period">
        <Money label="Bought" value={bought} />
        {interest > 0 && <Money label="Interest added" value={interest} />}
        <Money label="Paid" value={paid} tone="clear" />
        {farmer.acres > 0 && <Money label="Bought per acre" value={Math.round(bought / farmer.acres)} />}
      </section>

      <div className="split profile-split">
        <section>
          <h2>History</h2>
          <Entries key={`${from}${to}`} entries={history} onRemove={setRemoving} />
        </section>
        <div className="stack">
          {farmer.due > 0 && <InterestCalculator farmer={farmer} history={data.history} onAdded={reload} />}
          <section>
            <h2>Products bought</h2>
            <ProductTotals products={productTotals(history.filter((h) => h.type === 'bill'))} />
          </section>
        </div>
      </div>

      {editing && <FarmerDialog farmer={farmer} onClose={() => setEditing(false)} onSaved={reload} />}
      {paying && <PaymentDialog farmer={farmer} onClose={() => setPaying(false)} onSaved={reload} />}
      {removing && (
        <FormDialog
          title={removing.type === 'interest' ? 'Remove this interest?' : 'Remove this payment?'}
          saveLabel={removing.type === 'interest' ? 'Remove interest' : 'Remove payment'} onClose={() => setRemoving(null)}
          onSave={async () => { await api.remove(`/${removing.type === 'interest' ? 'interest' : 'payments'}/${removing._id}`); reload(); }}
        >
          <p>
            {removing.type === 'interest'
              ? `${rupees(removing.total)} interest will be taken off the balance.`
              : `${rupees(removing.paid)} received on ${formatDate(removing.date)} will be added back to the balance.`} This cannot be undone.
          </p>
        </FormDialog>
      )}
      {deleting && (
        <FormDialog title={`Remove ${farmer.name}?`} saveLabel="Remove farmer" onClose={() => setDeleting(false)} onSave={async () => { await api.remove(`/farmers/${id}`); navigate('/farmers', { replace: true }); }}>
          <p>Nothing was billed to this farmer, so only the name, number and address are removed.</p>
        </FormDialog>
      )}
    </>
  );
}
