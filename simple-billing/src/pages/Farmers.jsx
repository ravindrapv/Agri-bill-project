import { useState } from 'react';
import { Link } from 'react-router-dom';
import { rupees } from '../../shared/format.js';
import { FarmerDialog, FarmerLine, Field, Loading, farmerMatches, useLoad } from '../ui.jsx';

export default function Farmers() {
  const { data, error, reload } = useLoad('/farmers');
  const [query, setQuery] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} onRetry={reload} />;

  const shown = data.filter((f) => farmerMatches(f, query) && (!onlyDue || f.due > 0));
  return (
    <>
      <div className="title-row">
        <h1>Farmers</h1>
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>Add farmer</button>
      </div>
      <p className="lead">Total to collect: <b className="due">{rupees(data.reduce((sum, f) => sum + f.due, 0))}</b></p>
      <Field label="Find a farmer" type="search" placeholder="Name or mobile number" value={query} onChange={(e) => setQuery(e.target.value)} />
      <label className="check"><input type="checkbox" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} /> Show only farmers with dues</label>
      <ul className="rows">
        {shown.map((f) => <li key={f._id}><Link to={`/farmers/${f._id}`}><FarmerLine farmer={f} /></Link></li>)}
      </ul>
      {!shown.length && <p className="note">{data.length ? 'No farmer matches this.' : 'No farmers yet. Add the first one to start billing.'}</p>}
      {adding && <FarmerDialog name={query} onClose={() => setAdding(false)} onSaved={() => { setQuery(''); reload(); }} />}
    </>
  );
}
