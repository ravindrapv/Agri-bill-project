import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/anek-kannada';
import './style.css';
import { isLoggedIn, login, logout } from './api.js';
import { ShopContext } from './shop.js';
import { Field, Loading, useLoad } from './ui.jsx';
import NewBill, { loadDraft, saveDraft } from './pages/NewBill.jsx';
import Bill from './pages/Bill.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Farmers from './pages/Farmers.jsx';
import FarmerProfile from './pages/FarmerProfile.jsx';
import Products from './pages/Products.jsx';

function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await login(new FormData(e.target).get('password'));
      window.location.reload();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <form onSubmit={submit}>
        <h1>Farmer billing</h1>
        <Field label="Shop password" name="password" type="password" autoComplete="current-password" autoFocus />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary wide" disabled={busy}>Open</button>
      </form>
    </main>
  );
}

function App() {
  const shop = useLoad('/shop');
  // Kept here so a half-made bill survives a look at another screen.
  const [draft, setDraft] = useState(loadDraft);
  useEffect(() => saveDraft(draft), [draft]);
  if (!shop.data) return <Loading error={shop.error} onRetry={shop.reload} />;
  return (
    <ShopContext value={shop.data}>
      <header className="cover">
        <div>
          <strong>{shop.data.name}</strong>
          <button type="button" onClick={logout}>Log out</button>
        </div>
      </header>
      <nav className="tabs" aria-label="Main">
        <NavLink to="/" end>Dashboard</NavLink>
        <NavLink to="/bill">New bill</NavLink>
        <NavLink to="/farmers">Farmers</NavLink>
        <NavLink to="/products">Products</NavLink>
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/bill" element={<NewBill draft={draft} setDraft={setDraft} />} />
          <Route path="/bills/:id" element={<Bill />} />
          <Route path="/farmers" element={<Farmers />} />
          <Route path="/farmers/:id" element={<FarmerProfile setDraft={setDraft} />} />
          <Route path="/products" element={<Products />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </ShopContext>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>{isLoggedIn() ? <App /> : <Login />}</BrowserRouter>,
);
