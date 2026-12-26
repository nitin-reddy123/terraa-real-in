import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

// Used for both /contact and /sell (sell passes a prefilled message).
export default function Contact({ sellMode = false }) {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const propertyId = searchParams.get('property');
  const [property, setProperty] = useState(null);
  const [form, setForm] = useState({
    name: user?.name || '', email: user?.email || '', phone: user?.phone || '',
    message: sellMode ? 'I would like to sell my property with Terraa Real.in. ' : '',
  });
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setForm((f) => ({
        ...f,
        name: f.name || user.name || '',
        email: f.email || user.email || '',
        phone: f.phone || user.phone || '',
      }));
    }
  }, [user]);

  useEffect(() => {
    if (propertyId) {
      api(`/api/properties/${propertyId}`)
        .then((data) => {
          setProperty(data.property);
          setForm((f) => ({ ...f, message: `I am interested in "${data.property.title}" (${data.property.location_name || data.property.area}). ` }));
        })
        .catch(() => setProperty(null));
    }
  }, [propertyId]);

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await api('/api/enquiries', {
        method: 'POST',
        body: JSON.stringify({ ...form, property_id: propertyId || null }),
      });
      setStatus('Thank you. Your message has been saved — Terraa Real.in will get back to you soon.');
      setForm({
        name: user?.name || '',
        email: user?.email || '',
        phone: user?.phone || '',
        message: '',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="section narrow">
      <h1 className="page-title">{sellMode ? 'Sell with Terraa Real.in' : 'Talk to Terraa Real.in'}</h1>
      <p className="page-sub">
        {sellMode
          ? 'Tell us a little about your property and we will help you sell it.'
          : property
            ? `Ask us anything about ${property.title}.`
            : 'Questions about buying, selling or investing? Write to us.'}
      </p>
      <form className="form" onSubmit={handleSubmit}>
        <label>Name
          <input required value={form.name} onChange={(e) => update('name', e.target.value)} />
        </label>
        <label>Email
          <input type="email" required value={form.email} onChange={(e) => update('email', e.target.value)} />
        </label>
        <label>Phone <span className="optional">(optional)</span>
          <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
        </label>
        <label>Message
          <textarea required rows={5} value={form.message} onChange={(e) => update('message', e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        {status && (
          <p className="success">
            {status}
            {user && user.role !== 'admin' && (
              <> <Link className="text-link" to="/customer-panel#enquiries">View in Customer Panel</Link></>
            )}
          </p>
        )}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Sending…' : 'Send message'}
        </button>
      </form>
    </main>
  );
}
