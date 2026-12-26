import { Link } from 'react-router-dom';
import { rupees } from '../../shared/format.js';
import { usePeriod } from '../period.jsx';
import { Entries, Money, ProductTotals } from '../tables.jsx';
import { Loading, useLoad } from '../ui.jsx';

const monthName = (month) => new Date(`${month}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function Dashboard() {
  const { from, to, picker } = usePeriod('three');
  const { data, error, reload } = useLoad(`/dashboard?from=${from}&to=${to}`);

  return (
    <>
      <div className="title-row">
        <h1>Dashboard</h1>
        <Link className="btn primary" to="/bill">New bill</Link>
      </div>
      {picker}
      {!data ? <Loading error={error} onRetry={reload} /> : (
        <>
          <section className="totals" aria-label="Totals">
            <Money label="Sold" value={data.totals.sold} />
            <Money label="Collected" value={data.totals.collected} tone="clear" />
            <Money label="Still to collect, all time" value={data.totals.due} tone="due" />
            <div className="money"><span>Bills made</span><strong>{data.totals.bills}</strong></div>
          </section>

          <section>
            <h2>Farmers</h2>
            {data.farmers.length ? (
              <div className="scroll" tabIndex="0" role="region" aria-label="Farmer totals">
                <table className="data">
                  <thead><tr><th>Name</th><th>Balance due</th><th>Bought</th><th>Paid</th><th>Acres</th><th>Bought per acre</th></tr></thead>
                  <tbody>
                    {data.farmers.map((f) => (
                      <tr key={f._id}>
                        <td><Link to={`/farmers/${f._id}`}>{f.name}</Link><small>{f.address}</small></td>
                        <td className={f.due > 0 ? 'due' : 'clear'}>{rupees(f.due)}</td>
                        <td>{rupees(f.bought)}</td>
                        <td>{rupees(f.paid)}</td>
                        <td>{f.acres ?? '–'}</td>
                        <td>{f.acres ? rupees(Math.round(f.bought / f.acres)) : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="note">No sales in this period and nothing to collect.</p>}
          </section>

          <div className="split">
            <section>
              <h2>Bills and payments</h2>
              <Entries key={`${from}${to}`} entries={data.entries} showFarmer />
            </section>
            <div className="stack">
              <section>
                <h2>Products sold</h2>
                <ProductTotals products={data.products} />
              </section>
              {data.months.length > 0 && (
                <section>
                  <h2>Month by month</h2>
                  <table className="data">
                    <thead><tr><th>Month</th><th>Sold</th><th>Collected</th></tr></thead>
                    <tbody>{data.months.map((m) => <tr key={m.month}><td>{monthName(m.month)}</td><td>{rupees(m.sold)}</td><td>{rupees(m.collected)}</td></tr>)}</tbody>
                  </table>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
