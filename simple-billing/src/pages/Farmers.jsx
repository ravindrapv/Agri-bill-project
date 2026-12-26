import { useState } from 'react';
import { Link } from 'react-router-dom';
import { roundMoney, rupees } from '../../shared/format.js';
import { isNew } from '../../shared/interest.js';
import { FarmerDialog, FarmerLine, Field, Loading, farmerMatches, isClear, useLoad } from '../ui.jsx';

const PAGE = 50;
const SHOW = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'due', label: 'With dues', test: (f) => f.due > 0 },
  { key: 'clear', label: 'Clear', test: isClear },
  { key: 'new', label: 'New', test: (f) => isNew(f.lastBill) },
];

export default function Farmers() {
  const { data, error, reload } = useLoad('/farmers');
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} onRetry={reload} />;

  const found = data.filter((f) => farmerMatches(f, query) && SHOW.find((s) => s.key === show).test(f));
  if (show === 'due') found.sort((a, b) => b.due - a.due);
  return (
    <>
      <div className="title-row">
        <h1>Farmers</h1>
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>Add farmer</button>
      </div>
      <p className="lead">Total to collect: <b className="due">{rupees(roundMoney(data.reduce((sum, f) => sum + f.due, 0)))}</b></p>
      <Field label="Find a farmer" type="search" placeholder="Name, village or mobile number" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
      <div className="choice" role="group" aria-label="Show">
        {SHOW.map((s) => <button key={s.key} type="button" aria-pressed={s.key === show} onClick={() => { setShow(s.key); setLimit(PAGE); }}>{s.label} ({data.filter(s.test).length})</button>)}
      </div>
      <ul className="rows">
        {found.slice(0, limit).map((f) => <li key={f._id}><Link to={`/farmers/${f._id}`}><FarmerLine farmer={f} /></Link></li>)}
      </ul>
      {found.length > limit && <button type="button" className="btn" onClick={() => setLimit((n) => n + PAGE)}>Show more ({found.length - limit} left)</button>}
      {!found.length && <p className="note">{data.length ? 'No farmer matches this.' : 'No farmers yet. Add the first one to start billing.'}</p>}
      {adding && <FarmerDialog name={query} onClose={() => setAdding(false)} onSaved={() => { setQuery(''); reload(); }} />}
    </>
  );
}
