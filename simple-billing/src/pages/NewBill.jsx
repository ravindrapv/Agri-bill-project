import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, newRequestId } from '../api.js';
import { billTotal, lineTotal, roundMoney, rupees, today } from '../../shared/format.js';
import { Due, FarmerDialog, FarmerLine, Field, Finder, Loading, ProductDialog, farmerMatches, productMatches, useLoad } from '../ui.jsx';

// paid is the typed text; paidFull keeps "paid in full" true when items change afterwards.
export const emptyDraft = () => ({ requestId: newRequestId(), farmerId: null, date: today(), paperNo: '', lines: [], paid: '', paidFull: false });

const DRAFT_KEY = 'agribill_simple_draft';

/** A half-made bill outlives a page reload, but not closing the tab. */
export function loadDraft() {
  try {
    return { ...emptyDraft(), ...JSON.parse(sessionStorage.getItem(DRAFT_KEY)) };
  } catch {
    return emptyDraft();
  }
}
export function saveDraft(draft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch { /* storage is blocked: the bill still works, it just will not survive a reload */ }
}

const twoDecimals = /^\d{0,7}(\.\d{0,2})?$/;

export default function NewBill({ draft, setDraft }) {
  const navigate = useNavigate();
  const farmers = useLoad('/farmers');
  const products = useLoad('/products');
  const [adding, setAdding] = useState(null); // { kind: 'farmer' | 'product', name }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [justAdded, setJustAdded] = useState(null); // its quantity box gets the cursor

  if (!farmers.data || !products.data) {
    return <Loading error={farmers.error || products.error} onRetry={() => { farmers.reload(); products.reload(); }} />;
  }

  const update = (change) => { setError(''); setDraft((d) => ({ ...d, ...(typeof change === 'function' ? change(d) : change) })); };

  const farmer = farmers.data.find((f) => f._id === draft.farmerId);
  const lines = draft.lines.flatMap((l) => {
    const product = products.data.find((p) => p._id === l.productId);
    return product ? [{ ...l, product }] : [];
  });
  const total = billTotal(lines);
  const paid = draft.paidFull ? total : roundMoney(draft.paid || 0);
  const credit = roundMoney(total - paid);

  const setLine = (productId, change) => update((d) => ({ lines: d.lines.map((l) => (l.productId === productId ? { ...l, ...change } : l)) }));
  const setQuantity = (productId, quantity) => setLine(productId, { quantity });
  const step = (line, by) => setQuantity(line.productId, String(Math.max(0, roundMoney((Number(line.quantity) || 0) + by))));

  function addLine(product) {
    if (lines.some((l) => l.productId === product._id)) setError(`${product.name} is already on this bill. Change its quantity below.`);
    else {
      setJustAdded(product._id);
      update((d) => ({ lines: [...d.lines, { productId: product._id, price: String(product.price), quantity: '0' }] }));
    }
  }

  async function generate() {
    const empty = lines.find((l) => !(Number(l.quantity) > 0));
    if (!lines.length) return setError('Add at least one product.');
    if (empty) return setError(`Enter the quantity for ${empty.product.name}, or remove it.`);
    const noRate = lines.find((l) => !(Number(l.price) > 0));
    if (noRate) return setError(`Enter the rate for ${noRate.product.name}.`);
    if (paid > total) return setError(`Paid amount is more than the bill total of ${rupees(total)}.`);
    setBusy(true);
    try {
      const bill = await api.post('/bills', {
        requestId: draft.requestId,
        farmerId: farmer._id,
        items: lines.map((l) => ({ productId: l.productId, price: Number(l.price), quantity: Number(l.quantity) })),
        date: draft.date,
        paperNo: draft.paperNo,
        paidNow: paid,
      });
      setDraft(emptyDraft());
      navigate(`/bills/${bill._id}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <>
      <h1>New bill</h1>
      <div className="bill-info">
        <Field label="Bill date" type="date" max={today()} value={draft.date} onChange={(e) => update({ date: e.target.value })} />
        <Field label="Paper bill number" placeholder="If you have one" value={draft.paperNo} onChange={(e) => update({ paperNo: e.target.value })} />
      </div>

      {farmer ? (
        <section className="chosen">
          <div>
            <b>{farmer.name}</b>
            <small>{farmer.address}, {farmer.mobile}</small>
            <Due amount={farmer.due} />
          </div>
          <div className="chosen-actions">
            <Link to={`/farmers/${farmer._id}`}>See history</Link>
            <button type="button" className="link" onClick={() => update({ farmerId: null })}>Change farmer</button>
          </div>
        </section>
      ) : (
        <>
          <Finder
            label="Farmer" placeholder="Type a name or mobile number" options={farmers.data} filter={farmerMatches}
            renderOption={(f) => <FarmerLine farmer={f} />}
            onPick={(f) => update({ farmerId: f._id })}
            addLabel="Add farmer" onAdd={(name) => setAdding({ kind: 'farmer', name })}
          />
          <button type="button" className="btn wide" onClick={() => setAdding({ kind: 'farmer', name: '' })}>Add farmer</button>
        </>
      )}

      {farmer && (
        <div className="bill-body">
          <div className="stack">
          <Finder
            label="Product" placeholder="Type a product name" options={products.data} filter={productMatches}
            renderOption={(p) => <span className="farmer-line"><b>{p.name}</b><span>{rupees(p.price)}{p.unit && ` / ${p.unit}`}</span></span>}
            onPick={addLine}
            autoFocus addLabel="Add product" onAdd={(name) => setAdding({ kind: 'product', name })}
          />

          {lines.length > 0 && (
            <ul className="lines">
              {lines.map((l) => (
                <li key={l.productId}>
                  <div className="line-name">
                    <b>{l.product.name}</b>
                  </div>
                  <label className="rate">
                    <span>Rate ₹</span>
                    <input type="text" inputMode="decimal" aria-label={`Rate of ${l.product.name}`} value={l.price} onFocus={(e) => e.target.select()} onChange={(e) => twoDecimals.test(e.target.value) && setLine(l.productId, { price: e.target.value })} />
                    {l.product.unit && <span>/ {l.product.unit}</span>}
                  </label>
                  <button type="button" className="link remove" aria-label={`Remove ${l.product.name}`} onClick={() => update((d) => ({ lines: d.lines.filter((x) => x.productId !== l.productId) }))}>Remove</button>
                  <div className="stepper">
                    <button type="button" aria-label={`Less ${l.product.name}`} onClick={() => step(l, -1)}>−</button>
                    <input
                      autoFocus={l.productId === justAdded}
                      type="text" inputMode="decimal" aria-label={`Quantity of ${l.product.name}`} value={l.quantity}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => twoDecimals.test(e.target.value) && setQuantity(l.productId, e.target.value)}
                      onBlur={() => l.quantity === '' && setQuantity(l.productId, '0')}
                    />
                    <button type="button" aria-label={`More ${l.product.name}`} onClick={() => step(l, 1)}>+</button>
                  </div>
                  <output className="line-total">{rupees(lineTotal(l.price, l.quantity))}</output>
                </li>
              ))}
            </ul>
          )}
          </div>

          <section className="sum">
            <p className="grand"><span>Total</span><output>{rupees(total)}</output></p>
            <div className="paid">
              <label htmlFor="paid">Paid now (₹)</label>
              <input
                id="paid" type="text" inputMode="decimal" placeholder="0" autoComplete="off"
                value={draft.paidFull ? String(total) : draft.paid}
                onChange={(e) => twoDecimals.test(e.target.value) && update({ paid: e.target.value, paidFull: false })}
              />
              <button type="button" className="btn" aria-pressed={draft.paidFull} onClick={() => update((d) => ({ paidFull: !d.paidFull, paid: '' }))}>Paid in full</button>
            </div>
            <p><span>Goes to credit</span><output className={credit > 0 ? 'due' : 'clear'}>{rupees(Math.max(0, credit))}</output></p>
            {error && <p className="error" role="alert">{error}</p>}
            <button type="button" className="btn primary wide" disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate bill'}</button>
          </section>
        </div>
      )}

      {adding?.kind === 'farmer' && (
        <FarmerDialog name={adding.name} onClose={() => setAdding(null)} onSaved={(f) => { farmers.set((all) => [...all, f]); update({ farmerId: f._id }); }} />
      )}
      {adding?.kind === 'product' && (
        <ProductDialog name={adding.name} onClose={() => setAdding(null)} onSaved={(p) => { products.set((all) => [...all, p]); addLine(p); }} />
      )}
    </>
  );
}
