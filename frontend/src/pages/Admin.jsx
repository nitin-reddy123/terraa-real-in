import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice } from '../api';
import { useAuth } from '../AuthContext';

const EMPTY = {
  title: '', purpose: 'buy', type: 'Apartment', area: '', price: '',
  bedrooms: '', bathrooms: '', size_sqft: '', description: '', image_url: '', featured: false,
};

export default function Admin() {
  const { user } = useAuth();
  const [properties, setProperties] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function load() {
    const [p, e] = await Promise.all([
      api('/api/properties'),
      api('/api/enquiries'),
    ]);
    setProperties(p.properties);
    setEnquiries(e.enquiries);
  }

  useEffect(() => {
    if (user?.role === 'admin') load().catch((err) => setError(err.message));
  }, [user]);

  if (!user) {
    return (
      <main className="section narrow">
        <h1 className="page-title">Admin</h1>
        <p className="page-sub">Please log in with the admin account.</p>
        <Link className="btn btn-primary" to="/login">Log in</Link>
      </main>
    );
  }
  if (user.role !== 'admin') {
    return (
      <main className="section narrow">
        <h1 className="page-title">Admin</h1>
        <p className="page-sub">This page is only for the Terraa Real.in admin.</p>
      </main>
    );
  }

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function startEdit(p) {
    setEditingId(p.id);
    setForm({
      title: p.title, purpose: p.purpose, type: p.type, area: p.area, price: p.price,
      bedrooms: p.bedrooms, bathrooms: p.bathrooms, size_sqft: p.size_sqft,
      description: p.description, image_url: p.image_url, featured: Boolean(p.featured),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setStatus('');
    try {
      if (editingId) {
        await api(`/api/properties/${editingId}`, { method: 'PUT', body: JSON.stringify(form) });
        setStatus('Property updated.');
      } else {
        await api('/api/properties', { method: 'POST', body: JSON.stringify(form) });
        setStatus('Property added.');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(p) {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      await api(`/api/properties/${p.id}`, { method: 'DELETE' });
      if (editingId === p.id) resetForm();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="section">
      <h1 className="page-title">Admin</h1>
      <p className="page-sub">Add, edit or remove properties, and read enquiries.</p>
      {error && <p className="error">{error}</p>}
      {status && <p className="success">{status}</p>}

      <h2 className="admin-heading">{editingId ? 'Edit property' : 'Add a property'}</h2>
      <form className="form form-grid" onSubmit={handleSubmit}>
        <label className="span-2">Title
          <input required value={form.title} onChange={(e) => update('title', e.target.value)} />
        </label>
        <label>Purpose
          <select value={form.purpose} onChange={(e) => update('purpose', e.target.value)}>
            <option value="buy">For sale (Buy)</option>
            <option value="rent">For rent</option>
            <option value="invest">For investment</option>
          </select>
        </label>
        <label>Type
          <select value={form.type} onChange={(e) => update('type', e.target.value)}>
            <option>Apartment</option>
            <option>Villa</option>
            <option>House</option>
            <option>Plot</option>
          </select>
        </label>
        <label>Area
          <input required value={form.area} onChange={(e) => update('area', e.target.value)} placeholder="e.g. Kokapet" />
        </label>
        <label>Price (₹{form.purpose === 'rent' ? ' per month' : ''})
          <input required type="number" min="1" value={form.price} onChange={(e) => update('price', e.target.value)} />
        </label>
        <label>Bedrooms
          <input type="number" min="0" value={form.bedrooms} onChange={(e) => update('bedrooms', e.target.value)} />
        </label>
        <label>Bathrooms
          <input type="number" min="0" value={form.bathrooms} onChange={(e) => update('bathrooms', e.target.value)} />
        </label>
        <label>Size (sq.ft)
          <input type="number" min="0" value={form.size_sqft} onChange={(e) => update('size_sqft', e.target.value)} />
        </label>
        <label className="span-2">Image URL
          <input value={form.image_url} onChange={(e) => update('image_url', e.target.value)} placeholder="https://…" />
        </label>
        <label className="span-2">Description
          <textarea rows={3} value={form.description} onChange={(e) => update('description', e.target.value)} />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={form.featured} onChange={(e) => update('featured', e.target.checked)} />
          Show on homepage (featured)
        </label>
        <div className="form-actions span-2">
          <button className="btn btn-primary">{editingId ? 'Save changes' : 'Add property'}</button>
          {editingId && (
            <button type="button" className="btn btn-quiet" onClick={resetForm}>Cancel edit</button>
          )}
        </div>
      </form>

      <h2 className="admin-heading">Properties ({properties.length})</h2>
      <div className="admin-list">
        {properties.map((p) => (
          <div key={p.id} className="admin-row">
            <div>
              <strong>{p.title}</strong>
              <span className="muted"> · {p.area} · {p.purpose === 'rent' ? 'Rent' : p.purpose === 'invest' ? 'Invest' : 'Sale'} · {formatPrice(p)}</span>
            </div>
            <div className="admin-row-actions">
              <button className="btn btn-quiet" onClick={() => startEdit(p)}>Edit</button>
              <button className="btn btn-quiet danger" onClick={() => handleDelete(p)}>Delete</button>
            </div>
          </div>
        ))}
      </div>

      <h2 className="admin-heading">Enquiries ({enquiries.length})</h2>
      {enquiries.length === 0 && <p className="muted">No enquiries yet.</p>}
      <div className="admin-list">
        {enquiries.map((e) => (
          <div key={e.id} className="enquiry">
            <p><strong>{e.name}</strong> <span className="muted">· {e.email}{e.phone ? ` · ${e.phone}` : ''}</span></p>
            {e.property_title && <p className="muted">About: {e.property_title} ({e.property_area})</p>}
            <p>{e.message}</p>
            <p className="muted small">{e.created_at} UTC</p>
          </div>
        ))}
      </div>
    </main>
  );
}
