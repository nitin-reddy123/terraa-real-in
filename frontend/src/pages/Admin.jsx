import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  api, formatMoney, formatPrice, parseImageInput, PROPERTY_CATEGORIES,
  PROPERTY_PURPOSES, propertyImages, propertyPurposeLabel,
} from '../api';
import { useAuth } from '../AuthContext';

const EMPTY = {
  title: '',
  purpose: 'buy',
  category: 'Open Plots',
  type: 'Plot',
  area: '',
  city: 'Hyderabad',
  price: '',
  bedrooms: '',
  bathrooms: '',
  size_sqft: '',
  plot_size: '',
  total_square_yards: '',
  road_facing: '',
  road_size: '',
  venture_name: '',
  location_name: '',
  village: '',
  mandal: '',
  district: '',
  state: 'Telangana',
  national_highway_distance: '',
  service_road_distance: '',
  outer_ring_road_distance: '',
  regional_ring_road_distance: '',
  owner_rate_per_sq_yard: '',
  final_negotiable_rate_per_sq_yard: '',
  description: '',
  image_urls: '',
  featured: false,
};

const TYPES_BY_CATEGORY = {
  'Open Plots': ['Plot', 'Residential Plot', 'Commercial Plot'],
  'Agricultural Lands': ['Agricultural Land', 'Farm Land'],
  Commercial: ['Commercial', 'Office Space', 'Shop', 'Retail Space', 'Warehouse'],
  Residential: ['Apartment', 'Villa', 'House', 'Independent House'],
};

function valueOrEmpty(value) {
  return value === null || value === undefined || value === 0 ? '' : value;
}

export default function Admin() {
  const { user } = useAuth();
  const [properties, setProperties] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [siteVisits, setSiteVisits] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [brokenPreviewImages, setBrokenPreviewImages] = useState(() => new Set());

  async function load() {
    const [p, e, v] = await Promise.all([
      // Protected admin endpoint: includes owner/final negotiable rates.
      api('/api/properties/admin'),
      api('/api/enquiries'),
      api('/api/site-visits'),
    ]);
    setProperties(p.properties);
    setEnquiries(e.enquiries);
    setSiteVisits(v.site_visits);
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
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === 'category' && !TYPES_BY_CATEGORY[value]?.includes(next.type)) {
        next.type = TYPES_BY_CATEGORY[value]?.[0] || next.type;
      }
      return next;
    });
  }

  function startEdit(p) {
    setEditingId(p.id);
    setForm({
      title: p.title || '',
      purpose: PROPERTY_PURPOSES.some((item) => item.value === p.purpose) ? p.purpose : 'buy',
      category: p.category || 'Residential',
      type: p.type || 'Apartment',
      area: p.area || '',
      city: p.city || 'Hyderabad',
      price: valueOrEmpty(p.price),
      bedrooms: valueOrEmpty(p.bedrooms),
      bathrooms: valueOrEmpty(p.bathrooms),
      size_sqft: valueOrEmpty(p.size_sqft),
      plot_size: p.plot_size || '',
      total_square_yards: valueOrEmpty(p.total_square_yards),
      road_facing: p.road_facing || '',
      road_size: p.road_size || '',
      venture_name: p.venture_name || '',
      location_name: p.location_name || p.area || '',
      village: p.village || '',
      mandal: p.mandal || '',
      district: p.district || '',
      state: p.state || 'Telangana',
      national_highway_distance: p.national_highway_distance || '',
      service_road_distance: p.service_road_distance || '',
      outer_ring_road_distance: p.outer_ring_road_distance || '',
      regional_ring_road_distance: p.regional_ring_road_distance || '',
      owner_rate_per_sq_yard: valueOrEmpty(p.owner_rate_per_sq_yard),
      final_negotiable_rate_per_sq_yard: valueOrEmpty(p.final_negotiable_rate_per_sq_yard),
      description: p.description || '',
      image_urls: propertyImages(p).join('\n'),
      featured: Boolean(p.featured),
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

  async function updateEnquiryStatus(enquiry, status) {
    setError('');
    setStatus('');
    try {
      const data = await api(`/api/enquiries/${enquiry.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setEnquiries((current) => current.map((item) => (
        item.id === enquiry.id ? data.enquiry : item
      )));
      setStatus('Enquiry status updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateSiteVisitStatus(visit, status) {
    setError('');
    setStatus('');
    try {
      const data = await api(`/api/site-visits/${visit.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSiteVisits((current) => current.map((item) => (
        item.id === visit.id ? data.site_visit : item
      )));
      setStatus('Site visit status updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  const totalSquareYards = Number(form.total_square_yards) || 0;
  const ownerTotal = totalSquareYards * (Number(form.owner_rate_per_sq_yard) || 0);
  const finalTotal = totalSquareYards * (Number(form.final_negotiable_rate_per_sq_yard) || 0);
  const previewImages = parseImageInput(form.image_urls);
  const typeOptions = [...new Set([
    ...(TYPES_BY_CATEGORY[form.category] || []),
    form.type,
  ].filter(Boolean))];

  return (
    <main className="section">
      <h1 className="page-title">Admin</h1>
      <p className="page-sub">Add, edit or remove properties, manage enquiries and confirm site visits.</p>
      {error && <p className="error">{error}</p>}
      {status && <p className="success">{status}</p>}

      <h2 className="admin-heading">{editingId ? 'Edit property' : 'Add a property'}</h2>
      <form className="form admin-property-form" onSubmit={handleSubmit}>
        <fieldset className="form-section">
          <legend>Basic</legend>
          <div className="form-grid">
            <label className="span-2">Title
              <input required value={form.title} onChange={(e) => update('title', e.target.value)} />
            </label>
            <label>Purpose
              <select value={form.purpose} onChange={(e) => update('purpose', e.target.value)}>
                {PROPERTY_PURPOSES.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            <label>Public price (₹)
              <input required type="number" min="1" step="1" value={form.price} onChange={(e) => update('price', e.target.value)} />
            </label>
            <label>Bedrooms
              <input type="number" min="0" step="1" value={form.bedrooms} onChange={(e) => update('bedrooms', e.target.value)} />
            </label>
            <label>Bathrooms
              <input type="number" min="0" step="1" value={form.bathrooms} onChange={(e) => update('bathrooms', e.target.value)} />
            </label>
            <label>Built-up size (sq.ft)
              <input type="number" min="0" step="1" value={form.size_sqft} onChange={(e) => update('size_sqft', e.target.value)} />
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={form.featured} onChange={(e) => update('featured', e.target.checked)} />
              Show on homepage (featured)
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Category &amp; Plot Details</legend>
          <div className="form-grid">
            <label>Category
              <select value={form.category} onChange={(e) => update('category', e.target.value)}>
                {PROPERTY_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </label>
            <label>Type
              <select value={form.type} onChange={(e) => update('type', e.target.value)}>
                {typeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label>Plot size
              <input value={form.plot_size} onChange={(e) => update('plot_size', e.target.value)} placeholder="e.g. 40 × 60 ft or 0.5 acre" />
            </label>
            <label>Total square yards
              <input type="number" min="0" step="any" value={form.total_square_yards} onChange={(e) => update('total_square_yards', e.target.value)} />
            </label>
            <label>Road facing
              <select value={form.road_facing} onChange={(e) => update('road_facing', e.target.value)}>
                <option value="">Select facing</option>
                {['East', 'West', 'North', 'South', 'North-East', 'North-West', 'South-East', 'South-West'].map((facing) => (
                  <option key={facing} value={facing}>{facing}</option>
                ))}
              </select>
            </label>
            <label>Road size
              <input value={form.road_size} onChange={(e) => update('road_size', e.target.value)} placeholder="e.g. 40 ft" />
            </label>
            <label className="span-2">Venture name
              <input value={form.venture_name} onChange={(e) => update('venture_name', e.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Location</legend>
          <div className="form-grid">
            <label>Location name
              <input required value={form.location_name} onChange={(e) => update('location_name', e.target.value)} placeholder="e.g. Tellapur" />
            </label>
            <label>Area / locality
              <input required value={form.area} onChange={(e) => update('area', e.target.value)} placeholder="e.g. Kokapet" />
            </label>
            <label>Village
              <input value={form.village} onChange={(e) => update('village', e.target.value)} />
            </label>
            <label>Mandal
              <input value={form.mandal} onChange={(e) => update('mandal', e.target.value)} />
            </label>
            <label>District
              <input value={form.district} onChange={(e) => update('district', e.target.value)} />
            </label>
            <label>State
              <input value={form.state} onChange={(e) => update('state', e.target.value)} />
            </label>
            <label>City
              <input value={form.city} onChange={(e) => update('city', e.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Road Access</legend>
          <p className="form-help">Enter a distance or access note, for example “2 km”, “500 m” or “Adjacent”.</p>
          <div className="form-grid">
            <label>Distance from National Highway
              <input value={form.national_highway_distance} onChange={(e) => update('national_highway_distance', e.target.value)} placeholder="e.g. 3 km" />
            </label>
            <label>Distance from Service Road
              <input value={form.service_road_distance} onChange={(e) => update('service_road_distance', e.target.value)} placeholder="e.g. Adjacent" />
            </label>
            <label>Distance from Outer Ring Road
              <input value={form.outer_ring_road_distance} onChange={(e) => update('outer_ring_road_distance', e.target.value)} placeholder="e.g. 4 km" />
            </label>
            <label>Distance from Regional Ring Road
              <input value={form.regional_ring_road_distance} onChange={(e) => update('regional_ring_road_distance', e.target.value)} placeholder="e.g. 18 km" />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section admin-only-section">
          <legend>Rates (Admin only)</legend>
          <p className="form-help">These rates are never shown on the public website or public API.</p>
          <div className="form-grid">
            <label>Owner rate per square yard (₹)
              <input type="number" min="0" step="any" value={form.owner_rate_per_sq_yard} onChange={(e) => update('owner_rate_per_sq_yard', e.target.value)} />
            </label>
            <label>Final negotiable rate per square yard (₹)
              <input type="number" min="0" step="any" value={form.final_negotiable_rate_per_sq_yard} onChange={(e) => update('final_negotiable_rate_per_sq_yard', e.target.value)} />
            </label>
            {(ownerTotal > 0 || finalTotal > 0) && (
              <div className="rate-totals span-2">
                {ownerTotal > 0 && <span>Owner-rate total: <strong>{formatMoney(ownerTotal)}</strong></span>}
                {finalTotal > 0 && <span>Final-rate total: <strong>{formatMoney(finalTotal)}</strong></span>}
                <span className="muted">Calculated for Admin only; public price is not changed automatically.</span>
              </div>
            )}
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Images &amp; Description</legend>
          <div className="form-grid">
            <label className="span-2">Site images (one image URL per line)
              <textarea
                rows={4}
                value={form.image_urls}
                onChange={(e) => update('image_urls', e.target.value)}
                placeholder={'https://example.com/site-1.jpg\nhttps://drive.google.com/file/d/FILE_ID/view?usp=sharing'}
              />
            </label>
            <div className="span-2">
              <p className="form-help">
                Google Drive links work too: share each Drive image as
                {' '}<strong>Anyone with the link</strong>, then paste the share link here.
                The first image is shown on customer property cards.
              </p>
              {previewImages.length > 0 && (
                <div className="admin-image-preview" aria-label="Site image preview">
                  {previewImages.map((image, index) => (brokenPreviewImages.has(image) ? (
                    <div key={`${image}-${index}`} className="admin-preview-broken">
                      Image {index + 1} could not load. Check the link and Drive sharing.
                    </div>
                  ) : (
                    <img
                      key={`${image}-${index}`}
                      src={image}
                      alt={`Site preview ${index + 1}`}
                      loading="lazy"
                      onError={() => setBrokenPreviewImages(
                        (previous) => new Set(previous).add(image),
                      )}
                    />
                  )))}
                </div>
              )}
            </div>
            <label className="span-2">Site description
              <textarea rows={5} value={form.description} onChange={(e) => update('description', e.target.value)} />
            </label>
          </div>
        </fieldset>

        <div className="form-actions">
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
              <span className="muted">
                {' '}· {p.category} · {p.location_name || p.area} · {propertyPurposeLabel(p)} · {formatPrice(p)}
                {p.total_square_yards > 0 ? ` · ${Number(p.total_square_yards).toLocaleString('en-IN')} sq.yd` : ''}
              </span>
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
            <div className="panel-list-head">
              <p>
                <strong>{e.customer_name || e.name}</strong>{' '}
                <span className="muted">
                  · {e.customer_email || e.email}
                  {(e.phone || e.customer_phone) ? ` · ${e.phone || e.customer_phone}` : ''}
                  {e.user_id ? ' · Customer account' : ' · Anonymous'}
                </span>
              </p>
              <span className={`status-badge status-${e.status || 'new'}`}>{e.status || 'new'}</span>
            </div>
            {e.property_title && (
              <p className="muted">
                About: {e.property_title} ({e.property_location_name || e.property_area})
              </p>
            )}
            <p>{e.message}</p>
            <div className="admin-status-row">
              <p className="muted small">{e.created_at} UTC</p>
              <label>Status
                <select
                  value={e.status || 'new'}
                  onChange={(event) => updateEnquiryStatus(e, event.target.value)}
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="closed">Closed</option>
                </select>
              </label>
            </div>
          </div>
        ))}
      </div>

      <h2 className="admin-heading">Site visit requests ({siteVisits.length})</h2>
      {siteVisits.length === 0 && <p className="muted">No site visit requests yet.</p>}
      <div className="admin-list">
        {siteVisits.map((visit) => (
          <div key={visit.id} className="enquiry">
            <div className="panel-list-head">
              <p>
                <strong>{visit.customer_name}</strong>{' '}
                <span className="muted">· {visit.customer_email} · {visit.phone}</span>
              </p>
              <span className={`status-badge status-${visit.status}`}>{visit.status}</span>
            </div>
            <p>
              <strong>{visit.property_title}</strong>{' '}
              <span className="muted">
                ({visit.property_location_name || visit.property_area})
              </span>
            </p>
            <p>
              Preferred: <strong>{visit.preferred_date}</strong> at {visit.preferred_time}
            </p>
            {visit.notes && <p>{visit.notes}</p>}
            <div className="admin-status-row">
              <p className="muted small">Requested {visit.created_at} UTC</p>
              <label>Status
                <select
                  value={visit.status}
                  onChange={(event) => updateSiteVisitStatus(visit, event.target.value)}
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
