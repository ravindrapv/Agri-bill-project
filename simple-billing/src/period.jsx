import { useState } from 'react';
import { today } from '../shared/format.js';
import { Field } from './ui.jsx';

function startOfMonth(monthsBack) {
  const [year, month] = today().split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 - monthsBack, 1)).toISOString().slice(0, 10);
}

const PERIODS = [
  { key: 'month', label: 'This month', from: () => startOfMonth(0) },
  { key: 'three', label: 'Last 3 months', from: () => startOfMonth(2) },
  { key: 'year', label: 'Last 12 months', from: () => startOfMonth(11) },
  { key: 'all', label: 'All time', from: () => '' },
  { key: 'dates', label: 'Choose dates' },
];

/** Gives the chosen days ({ from, to }, empty meaning no limit) and the buttons that choose them. */
export function usePeriod(initial) {
  const [key, setKey] = useState(initial);
  const [dates, setDates] = useState({ from: startOfMonth(2), to: today() });
  const chosen = PERIODS.find((p) => p.key === key);
  const { from, to } = key === 'dates' ? dates : { from: chosen.from(), to: '' };

  const picker = (
    <div className="period">
      <div role="group" aria-label="Period">
        {PERIODS.map((p) => <button key={p.key} type="button" aria-pressed={p.key === key} onClick={() => setKey(p.key)}>{p.label}</button>)}
      </div>
      {key === 'dates' && (
        <div className="period-dates">
          <Field label="From" type="date" max={dates.to || today()} value={dates.from} onChange={(e) => setDates((d) => ({ ...d, from: e.target.value }))} />
          <Field label="To" type="date" min={dates.from} max={today()} value={dates.to} onChange={(e) => setDates((d) => ({ ...d, to: e.target.value }))} />
        </div>
      )}
    </div>
  );
  return { from, to, picker };
}
