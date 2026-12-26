import { useEffect, useId, useRef, useState } from 'react';
import { api } from './api.js';
import { rupees } from '../shared/format.js';
import { isNew } from '../shared/interest.js';

/** Loads a path and keeps it in state. `set` lets a screen add or change a saved row without reloading. */
export function useLoad(path) {
  const [state, setState] = useState({ data: null, error: '' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    api.get(path).then(
      (data) => current && setState({ data, error: '' }),
      (e) => current && setState({ data: null, error: e.message }),
    );
    return () => { current = false; };
  }, [path, round]);
  return {
    ...state,
    reload: () => setRound((n) => n + 1),
    set: (change) => setState((s) => ({ ...s, data: change(s.data) })),
  };
}

export function Loading({ error, onRetry }) {
  if (!error) {
    return (
      <div className="loading" role="status" aria-label="Loading">
        <span className="bone title" /><span className="bone block" />
        {[1, 2, 3, 4].map((n) => <span key={n} className="bone row" />)}
      </div>
    );
  }
  return (
    <div className="note" role="alert">
      <p>{error}</p>
      <button type="button" className="btn" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function Field({ label, hint, ...input }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" {...input} />
      {hint && <small>{hint}</small>}
    </div>
  );
}

/** A dialog holding one form. `onSave` may throw; the message is shown and the typed values stay. */
export function FormDialog({ title, saveLabel, onSave, onClose, children }) {
  const ref = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(Object.fromEntries(new FormData(e.target)));
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <form onSubmit={submit} noValidate>
        <h2>{title}</h2>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : saveLabel}</button>
        </div>
      </form>
    </dialog>
  );
}

export function FarmerDialog({ farmer, name = '', onSaved, onClose }) {
  const startsWithNumber = /^[+\d]/.test(name);
  return (
    <FormDialog
      title={farmer ? 'Edit farmer' : 'Add farmer'}
      saveLabel={farmer ? 'Save changes' : 'Add farmer'}
      onClose={onClose}
      onSave={async (values) => onSaved(await (farmer ? api.put(`/farmers/${farmer._id}`, values) : api.post('/farmers', values)))}
    >
      <Field label="Name" name="name" defaultValue={farmer?.name ?? (startsWithNumber ? '' : name)} autoFocus />
      <Field label="Mobile number" name="mobile" type="tel" inputMode="tel" defaultValue={farmer?.mobile ?? (startsWithNumber ? name : '')} hint="10 digits. The bill goes to this number on WhatsApp." />
      <Field label="Address or village" name="address" defaultValue={farmer?.address} />
      <Field label="Acres" name="acres" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={farmer?.acres ?? ''} hint="You can leave this empty." />
    </FormDialog>
  );
}

export function ProductDialog({ product, name = '', onSaved, onClose }) {
  return (
    <FormDialog
      title={product ? 'Edit product' : 'Add product'}
      saveLabel={product ? 'Save changes' : 'Add product'}
      onClose={onClose}
      onSave={async (values) => onSaved(await (product ? api.put(`/products/${product._id}`, values) : api.post('/products', values)))}
    >
      <Field label="Product name" name="name" defaultValue={product?.name ?? name} autoFocus />
      <Field label="Price for one (₹)" name="price" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={product?.price} />
      <Field label="Sold by" name="unit" defaultValue={product?.unit} placeholder="bag, pack, litre, kg" hint="You can leave this empty." />
    </FormDialog>
  );
}

const matches = (text, query) => text.toLowerCase().includes(query.trim().toLowerCase());
export const farmerMatches = (f, query) => matches(f.name, query) || matches(f.address, query) || (/\d/.test(query) && f.mobile.includes(query.replace(/\D/g, '')));
export const productMatches = (p, query) => matches(p.name, query);

/** Type a name, the matches show below, tap one to choose it. Arrow keys and Enter work too. */
export function Finder({ label, placeholder, options, filter, renderOption, onPick, addLabel, onAdd, autoFocus }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const found = options.filter((o) => filter(o, query));
  const shown = found.slice(0, 30);
  const rows = [...shown.map((option) => ({ option })), { add: true }];

  function choose(row) {
    setOpen(false);
    setQuery('');
    setActive(0);
    if (row.add) onAdd(query.trim());
    else onPick(row.option);
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length);
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      choose(rows[Math.min(active, rows.length - 1)]);
    } else if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div className="finder" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id} type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} autoComplete="off" autoFocus={autoFocus}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        placeholder={placeholder} value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label}>
          {rows.map((row, i) => (
            <li
              key={row.add ? 'add' : row.option._id} id={`${id}-${i}`} role="option" aria-selected={i === active}
              className={row.add ? 'add' : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(row)}
            >
              {row.add ? (query.trim() ? `+ ${addLabel} “${query.trim()}”` : `+ ${addLabel}`) : renderOption(row.option)}
            </li>
          ))}
          {found.length > shown.length && <li className="more" role="presentation">{found.length - shown.length} more. Keep typing to find them.</li>}
        </ul>
      )}
    </div>
  );
}

export const isClear = (f) => Boolean(f.lastBill) && f.due <= 0;

/** New: bought within the last month. Clear: has bought before and owes nothing now. */
export function Tags({ farmer }) {
  const fresh = isNew(farmer.lastBill);
  const clear = isClear(farmer);
  if (!fresh && !clear) return null;
  return (
    <span className="tags">
      {fresh && <span className="tag new" title="Bought within the last month">New</span>}
      {clear && <span className="tag paid" title="Everything is paid">Clear</span>}
    </span>
  );
}

export const Due = ({ amount }) => (amount > 0 ? <span className="due">{rupees(amount)} due</span> : <span className="clear">No dues</span>);

export const FarmerLine = ({ farmer }) => (
  <span className="farmer-line">
    <span><Tags farmer={farmer} /><b>{farmer.name}</b><small>{farmer.address}, {farmer.mobile}</small></span>
    <Due amount={farmer.due} />
  </span>
);

export const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
    <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.96L2 22l5.2-1.5A9.93 9.93 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.08.89.83-3-.2-.31a8.2 8.2 0 1 1 6.93 3.75Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.16.25-.63.8-.78.97-.14.16-.29.18-.53.06a6.7 6.7 0 0 1-3.35-2.93c-.25-.43.25-.4.72-1.34.08-.16.04-.3-.02-.43l-.76-1.82c-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.65.3-.22.25-.86.84-.86 2.05s.88 2.38 1 2.54c.12.17 1.74 2.65 4.2 3.72 1.57.67 2.18.73 2.96.61.48-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.11-.22-.17-.47-.3Z" />
  </svg>
);
