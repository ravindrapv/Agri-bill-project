import { useState } from 'react';
import { api } from '../api.js';
import { rupees } from '../../shared/format.js';
import { Field, FormDialog, Loading, ProductDialog, productMatches, useLoad } from '../ui.jsx';

export default function Products() {
  const { data, error, reload } = useLoad('/products');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null); // a product, or {} for a new one
  const [removing, setRemoving] = useState(null);
  if (!data) return <Loading error={error} onRetry={reload} />;

  const shown = data.filter((p) => productMatches(p, query));
  return (
    <>
      <div className="title-row">
        <h1>Products</h1>
        <button type="button" className="btn primary" onClick={() => setEditing({})}>Add product</button>
      </div>
      <Field label="Find a product" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="rows">
        {shown.map((p) => (
          <li key={p._id} className="product">
            <span><b>{p.name}</b><small>{rupees(p.price)}{p.unit && ` / ${p.unit}`}</small></span>
            <button type="button" className="link" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>Edit</button>
            <button type="button" className="link" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}>Remove</button>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="note">{data.length ? 'No product matches this.' : 'No products yet. Add each one with its price.'}</p>}
      {editing && <ProductDialog product={editing._id ? editing : undefined} name={query} onClose={() => setEditing(null)} onSaved={() => { setQuery(''); reload(); }} />}
      {removing && (
        <FormDialog title={`Remove ${removing.name}?`} saveLabel="Remove product" onClose={() => setRemoving(null)} onSave={async () => { await api.remove(`/products/${removing._id}`); reload(); }}>
          <p>It will not show for new bills. Old bills stay as they are.</p>
        </FormDialog>
      )}
    </>
  );
}
