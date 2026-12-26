import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export default function SiteVisitForm({
  properties = null,
  fixedProperty = null,
  onCreated,
  compact = false,
}) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    property_id: fixedProperty?.id || '',
    preferred_date: tomorrow(),
    preferred_time: '11:00',
    phone: user?.phone || '',
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setForm((current) => ({
      ...current,
      property_id: fixedProperty?.id || current.property_id,
      phone: current.phone || user?.phone || '',
    }));
  }, [fixedProperty?.id, user?.phone]);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const data = await api('/api/site-visits', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          property_id: Number(form.property_id),
        }),
      });
      setSuccess('Site visit requested. Terraa Real.in will confirm it soon.');
      setForm((current) => ({ ...current, notes: '' }));
      onCreated?.(data.site_visit);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="panel-empty">
        <p>Please log in to request a site visit.</p>
        <Link className="btn btn-primary" to="/login">Log in</Link>
      </div>
    );
  }
  if (user.role === 'admin') {
    return <p className="muted">Site visits are requested from a customer account. You can manage requests in Admin.</p>;
  }

  return (
    <form className={`form site-visit-form ${compact ? 'site-visit-form-compact' : ''}`} onSubmit={handleSubmit}>
      {!fixedProperty && (
        <label className="span-2">Property
          <select
            required
            value={form.property_id}
            onChange={(e) => update('property_id', e.target.value)}
          >
            <option value="">Select a property</option>
            {(properties || []).map((property) => (
              <option key={property.id} value={property.id}>
                {property.title} — {property.location_name || property.area}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>Preferred date
        <input
          required
          type="date"
          min={new Date().toISOString().slice(0, 10)}
          value={form.preferred_date}
          onChange={(e) => update('preferred_date', e.target.value)}
        />
      </label>
      <label>Preferred time
        <input
          required
          type="time"
          value={form.preferred_time}
          onChange={(e) => update('preferred_time', e.target.value)}
        />
      </label>
      <label>Phone
        <input
          required
          type="tel"
          autoComplete="tel"
          value={form.phone}
          onChange={(e) => update('phone', e.target.value)}
          placeholder="Your mobile number"
        />
      </label>
      <label className={fixedProperty ? '' : 'span-2'}>Notes <span className="optional">(optional)</span>
        <textarea
          rows={compact ? 2 : 3}
          value={form.notes}
          onChange={(e) => update('notes', e.target.value)}
          placeholder="Anything we should know?"
        />
      </label>
      {error && <p className="error span-2">{error}</p>}
      {success && (
        <p className="success span-2">
          {success}{' '}
          <Link className="text-link" to="/customer-panel#site-visits">View in Customer Panel</Link>
        </p>
      )}
      <div className="form-actions span-2">
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Requesting…' : 'Request site visit'}
        </button>
      </div>
    </form>
  );
}
