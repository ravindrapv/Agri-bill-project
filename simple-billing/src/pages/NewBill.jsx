import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, newRequestId } from '../api.js';
import { billTotal, lineTotal, roundMoney, rupees } from '../../shared/format.js';
import { Due, FarmerDialog, FarmerLine, Finder, Loading, ProductDialog, farmerMatches, productMatches, useLoad } from '../ui.jsx';

// paid is the typed text; paidFull keeps "paid in full" true when items change afterwards.
export const emptyDraft = () => ({ requestId: newRequestId(), farmerId: null, lines: [], paid: '', paidFull: false });

const twoDecimals = /^\d{0,7}(\.\d{0,2})?$/;

export default function NewBill({ draft, setDraft }) {
  const navigate = useNavigate();
  const farmers = useLoad('/farmers');
  const products = useLoad('/products');
  const [adding, setAdding] = useState(null); // { kind: 'farmer' | 'product', name }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!farmers.data || !products.data) {
    return <Loading error={farmers.error || products.error} onRetry={() => { farmers.reload(); products.reload(); }} />;
  }

  const update = (change) => { setError(''); setDraft((d) => ({ ...d, ...(typeof change === 'function' ? change(d) : change) })); };

  const farmer = farmers.data.find((f) => f._id === draft.farmerId);
  // Prices always come from the product list, so a price edit shows here at once.
  const lines = draft.lines.flatMap((l) => {
    const product = products.data.find((p) => p._id === l.productId);
    return product ? [{ ...l, product, price: product.price }] : [];
  });
  const total = billTotal(lines);
  const paid = draft.paidFull ? total : roundMoney(draft.paid || 0);
  const credit = roundMoney(total - paid);

  const setQuantity = (productId, quantity) => update((d) => ({ lines: d.lines.map((l) => (l.productId === productId ? { ...l, quantity } : l)) }));
  const step = (line, by) => setQuantity(line.productId, String(Math.max(0, roundMoney((Number(line.quantity) || 0) + by))));

  function addLine(product) {
    if (lines.some((l) => l.productId === product._id)) setError(`${product.name} is already on this bill. Change its quantity below.`);
    else update((d) => ({ lines: [...d.lines, { productId: product._id, quantity: '0' }] }));
  }

  async function generate() {
    const empty = lines.find((l) => !(Number(l.quantity) > 0));
    if (!lines.length) return setError('Add at least one product.');
    if (empty) return setError(`Enter the quantity for ${empty.product.name}, or remove it.`);
    if (paid > total) return setError(`Paid amount is more than the bill total of ${rupees(total)}.`);
    setBusy(true);
    try {
      const bill = await api.post('/bills', {
        requestId: draft.requestId,
        farmerId: farmer._id,
        items: lines.map((l) => ({ productId: l.productId, quantity: Number(l.quantity) })),
        total,
        paidNow: paid,
      });
      setDraft(emptyDraft());
      navigate(`/bills/${bill._id}`);
    } catch (e) {
      products.reload();
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <>
      <h1>New bill</h1>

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
        <>
          <Finder
            label="Product" placeholder="Type a product name" options={products.data} filter={productMatches}
            renderOption={(p) => <span className="farmer-line"><b>{p.name}</b><span>{rupees(p.price)}{p.unit && ` / ${p.unit}`}</span></span>}
            onPick={addLine}
            addLabel="Add product" onAdd={(name) => setAdding({ kind: 'product', name })}
          />

          {lines.length > 0 && (
            <ul className="lines">
              {lines.map((l) => (
                <li key={l.productId}>
                  <div className="line-name">
                    <b>{l.product.name}</b>
                    <small>{rupees(l.price)}{l.product.unit && ` / ${l.product.unit}`}</small>
                  </div>
                  <button type="button" className="link remove" aria-label={`Remove ${l.product.name}`} onClick={() => update((d) => ({ lines: d.lines.filter((x) => x.productId !== l.productId) }))}>Remove</button>
                  <div className="stepper">
                    <button type="button" aria-label={`Less ${l.product.name}`} onClick={() => step(l, -1)}>−</button>
                    <input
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
        </>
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
