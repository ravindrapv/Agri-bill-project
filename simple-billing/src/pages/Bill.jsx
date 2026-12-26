import { Link, useParams } from 'react-router-dom';
import { useShop } from '../shop.js';
import { billMessage, formatDate, quantityLabel, rupees, whatsappLink } from '../../shared/format.js';
import { Loading, WhatsAppIcon, useLoad } from '../ui.jsx';

export default function Bill() {
  const { id } = useParams();
  const shop = useShop();
  const { data: bill, error, reload } = useLoad(`/bills/${id}`);
  if (!bill) return <Loading error={error} onRetry={reload} />;

  return (
    <>
      <article className="memo">
        <header>
          <h1>{shop.name}</h1>
          {shop.address && <p>{shop.address}</p>}
          {shop.phone && <p>Phone: {shop.phone}</p>}
        </header>
        <div className="memo-meta">
          <div><b>{bill.farmer.name}</b><br />{bill.farmer.address}<br />{bill.farmer.mobile}</div>
          <div>Bill No. <b className="bill-no">{bill.number}</b><br />{formatDate(bill.createdAt)}</div>
        </div>
        <table>
          <thead><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            {bill.items.map((i) => (
              <tr key={i.productId}><td>{i.name}</td><td>{quantityLabel(i)}</td><td>{rupees(i.price)}</td><td>{rupees(i.total)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="grand"><th colSpan="3">Bill total</th><td>{rupees(bill.total)}</td></tr>
            <tr><th colSpan="3">Paid now</th><td>{rupees(bill.paidNow)}</td></tr>
            {bill.previousDue > 0 && <tr><th colSpan="3">Earlier balance</th><td>{rupees(bill.previousDue)}</td></tr>}
            <tr className="balance"><th colSpan="3">Total balance due</th><td>{rupees(bill.dueAfter)}</td></tr>
          </tfoot>
        </table>
      </article>

      <div className="after-bill">
        <a className="btn whatsapp wide" href={whatsappLink(bill.farmer.mobile, billMessage(bill, shop))} target="_blank" rel="noreferrer">
          <WhatsAppIcon /> Send on WhatsApp
        </a>
        <button type="button" className="btn" onClick={() => window.print()}>Print or save PDF</button>
        <Link className="btn" to={`/farmers/${bill.farmerId}`}>See history</Link>
        <Link className="btn wide" to="/">Make another bill</Link>
      </div>
    </>
  );
}
