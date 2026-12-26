import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import PropertyCard from '../components/PropertyCard';
import SiteVisitForm from '../components/SiteVisitForm';

const TABS = [
  ['overview', 'Overview'],
  ['profile', 'Profile'],
  ['favourites', 'Favourites'],
  ['enquiries', 'My Enquiries'],
  ['site-visits', 'Site Visits'],
];

function statusLabel(status) {
  return String(status || '').replace(/^\w/, (letter) => letter.toUpperCase());
}

function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(`${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatVisitDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function CustomerPanel() {
  const { user, updateUser } = useAuth();
  const location = useLocation();
  const initialTab = TABS.some(([id]) => `#${id}` === location.hash)
    ? location.hash.slice(1)
    : 'overview';
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState({ name: '', email: '', phone: '' });
  const [favourites, setFavourites] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [siteVisits, setSiteVisits] = useState([]);
  const [properties, setProperties] = useState([]);
  const [profileStatus, setProfileStatus] = useState('');
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [passwordStatus, setPasswordStatus] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (TABS.some(([id]) => `#${id}` === location.hash)) {
      setTab(location.hash.slice(1));
    }
  }, [location.hash]);

  useEffect(() => {
    if (!user || user.role === 'admin') {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api('/api/auth/me'),
      api('/api/favourites'),
      api('/api/enquiries/mine'),
      api('/api/site-visits/mine'),
      api('/api/properties'),
    ])
      .then(([me, favs, enqs, visits, props]) => {
        if (cancelled) return;
        setProfile({
          name: me.user.name || '',
          email: me.user.email || '',
          phone: me.user.phone || '',
        });
        updateUser(me.user);
        setFavourites(favs.properties || []);
        setEnquiries(enqs.enquiries || []);
        setSiteVisits(visits.site_visits || []);
        setProperties(props.properties || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
    // updateUser is stable enough for this page load; user identity is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  const upcomingVisits = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return siteVisits.filter((visit) => (
      ['pending', 'confirmed'].includes(visit.status)
      && visit.preferred_date >= today
    ));
  }, [siteVisits]);

  function chooseTab(nextTab) {
    setTab(nextTab);
    window.history.replaceState(null, '', `#${nextTab}`);
  }

  async function saveProfile(e) {
    e.preventDefault();
    setBusy('profile');
    setError('');
    setProfileStatus('');
    try {
      const data = await api('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: profile.name, phone: profile.phone }),
      });
      updateUser(data.user);
      setProfile({
        name: data.user.name || '',
        email: data.user.email || '',
        phone: data.user.phone || '',
      });
      setProfileStatus('Profile saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setPasswordStatus('');
    setError('');
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy('password');
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: passwordForm.current_password,
          new_password: passwordForm.new_password,
        }),
      });
      setPasswordForm({ current_password: '', new_password: '', confirm_password: '' });
      setPasswordStatus('Password changed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  function handleFavouriteChange(id, isFavourite) {
    if (!isFavourite) {
      setFavourites((current) => current.filter((property) => property.id !== id));
    }
  }

  async function cancelVisit(visit) {
    if (!window.confirm(`Cancel your site visit for “${visit.property_title}”?`)) return;
    setBusy(`visit-${visit.id}`);
    setError('');
    try {
      const data = await api(`/api/site-visits/${visit.id}/cancel`, { method: 'PATCH' });
      setSiteVisits((current) => current.map((item) => (
        item.id === visit.id ? data.site_visit : item
      )));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  if (!user) {
    return (
      <main className="section narrow">
        <h1 className="page-title">Customer Panel</h1>
        <p className="page-sub">Log in to see your profile, favourites, enquiries and site visits.</p>
        <Link className="btn btn-primary" to="/login">Log in</Link>
      </main>
    );
  }

  if (user.role === 'admin') {
    return (
      <main className="section narrow">
        <h1 className="page-title">Customer Panel</h1>
        <p className="page-sub">You are logged in as Admin. Customer enquiries and site visits are managed in Admin.</p>
        <Link className="btn btn-primary" to="/admin">Open Admin</Link>
      </main>
    );
  }

  return (
    <main className="section customer-panel">
      <p className="eyebrow">Terraa Real.in</p>
      <h1 className="page-title">Customer Panel</h1>
      <p className="page-sub">Welcome, {profile.name || user.name}. Everything you saved and requested is here.</p>

      <div className="panel-tabs" role="tablist" aria-label="Customer Panel sections">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'panel-tab panel-tab-on' : 'panel-tab'}
            onClick={() => chooseTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="error panel-message">{error}</p>}
      {loading && <p className="muted">Loading your panel…</p>}

      {!loading && tab === 'overview' && (
        <section>
          <div className="stat-grid">
            <button type="button" className="stat-card" onClick={() => chooseTab('favourites')}>
              <strong>{favourites.length}</strong>
              <span>Favourite properties</span>
            </button>
            <button type="button" className="stat-card" onClick={() => chooseTab('enquiries')}>
              <strong>{enquiries.length}</strong>
              <span>My enquiries</span>
            </button>
            <button type="button" className="stat-card" onClick={() => chooseTab('site-visits')}>
              <strong>{upcomingVisits.length}</strong>
              <span>Upcoming site visits</span>
            </button>
          </div>

          <div className="panel-card">
            <h2>Next site visit</h2>
            {upcomingVisits.length === 0 ? (
              <>
                <p className="muted">No upcoming site visit yet.</p>
                <button type="button" className="btn btn-primary" onClick={() => chooseTab('site-visits')}>
                  Request a site visit
                </button>
              </>
            ) : (
              <p>
                <strong>{upcomingVisits[0].property_title}</strong><br />
                {formatVisitDate(upcomingVisits[0].preferred_date)} at {upcomingVisits[0].preferred_time}
                {' · '}<span className={`status-badge status-${upcomingVisits[0].status}`}>{statusLabel(upcomingVisits[0].status)}</span>
              </p>
            )}
          </div>
        </section>
      )}

      {!loading && tab === 'profile' && (
        <section className="panel-two-column">
          <div className="panel-card">
            <h2>Your profile</h2>
            <form className="form" onSubmit={saveProfile}>
              <label>Name
                <input
                  required
                  value={profile.name}
                  onChange={(e) => setProfile((current) => ({ ...current, name: e.target.value }))}
                />
              </label>
              <label>Email
                <input value={profile.email} readOnly aria-readonly="true" />
              </label>
              <label>Phone
                <input
                  type="tel"
                  autoComplete="tel"
                  value={profile.phone}
                  onChange={(e) => setProfile((current) => ({ ...current, phone: e.target.value }))}
                  placeholder="Your mobile number"
                />
              </label>
              {profileStatus && <p className="success">{profileStatus}</p>}
              <button className="btn btn-primary" disabled={busy === 'profile'}>
                {busy === 'profile' ? 'Saving…' : 'Save profile'}
              </button>
            </form>
          </div>

          <div className="panel-card">
            <h2>Change password</h2>
            <form className="form" onSubmit={changePassword}>
              <label>Current password
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={passwordForm.current_password}
                  onChange={(e) => setPasswordForm((current) => ({ ...current, current_password: e.target.value }))}
                />
              </label>
              <label>New password
                <input
                  required
                  minLength={6}
                  type="password"
                  autoComplete="new-password"
                  value={passwordForm.new_password}
                  onChange={(e) => setPasswordForm((current) => ({ ...current, new_password: e.target.value }))}
                />
              </label>
              <label>Confirm new password
                <input
                  required
                  minLength={6}
                  type="password"
                  autoComplete="new-password"
                  value={passwordForm.confirm_password}
                  onChange={(e) => setPasswordForm((current) => ({ ...current, confirm_password: e.target.value }))}
                />
              </label>
              {passwordStatus && <p className="success">{passwordStatus}</p>}
              <button className="btn btn-quiet" disabled={busy === 'password'}>
                {busy === 'password' ? 'Changing…' : 'Change password'}
              </button>
            </form>
          </div>
        </section>
      )}

      {!loading && tab === 'favourites' && (
        <section>
          <h2 className="panel-heading">Favourite properties</h2>
          {favourites.length === 0 ? (
            <div className="panel-empty">
              <p>Nothing saved yet. Tap the heart on any property to keep it here.</p>
              <Link className="btn btn-primary" to="/properties">Browse properties</Link>
            </div>
          ) : (
            <div className="grid">
              {favourites.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  isFavourite
                  onFavouriteChange={handleFavouriteChange}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && tab === 'enquiries' && (
        <section>
          <h2 className="panel-heading">My enquiries</h2>
          {enquiries.length === 0 ? (
            <div className="panel-empty">
              <p>No enquiries yet. When you contact Terraa Real.in while logged in, your message will appear here.</p>
              <Link className="btn btn-primary" to="/contact">Send an enquiry</Link>
            </div>
          ) : (
            <div className="panel-list">
              {enquiries.map((enquiry) => (
                <article className="panel-list-item" key={enquiry.id}>
                  <div className="panel-list-head">
                    <h3>
                      {enquiry.property_id ? (
                        <Link className="text-link" to={`/properties/${enquiry.property_id}`}>
                          {enquiry.property_title || 'Property enquiry'}
                        </Link>
                      ) : 'General enquiry'}
                    </h3>
                    <span className={`status-badge status-${enquiry.status}`}>{statusLabel(enquiry.status)}</span>
                  </div>
                  {enquiry.property_location_name && (
                    <p className="muted">{enquiry.property_location_name}</p>
                  )}
                  <p>{enquiry.message}</p>
                  <p className="muted small">{formatDateTime(enquiry.created_at)}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && tab === 'site-visits' && (
        <section>
          <div className="panel-card">
            <h2>Request a site visit</h2>
            <p className="muted">Choose a property and a time that works for you. Terraa Real.in will confirm the visit.</p>
            <SiteVisitForm
              properties={properties}
              onCreated={(visit) => setSiteVisits((current) => [visit, ...current])}
            />
          </div>

          <h2 className="panel-heading">My site visit requests</h2>
          {siteVisits.length === 0 ? (
            <div className="panel-empty">
              <p>No site visit requests yet.</p>
            </div>
          ) : (
            <div className="panel-list">
              {siteVisits.map((visit) => (
                <article className="panel-list-item" key={visit.id}>
                  <div className="panel-list-head">
                    <h3>
                      <Link className="text-link" to={`/properties/${visit.property_id}`}>
                        {visit.property_title}
                      </Link>
                    </h3>
                    <span className={`status-badge status-${visit.status}`}>{statusLabel(visit.status)}</span>
                  </div>
                  <p className="muted">
                    {visit.property_location_name || visit.property_area}
                    {visit.property_category ? ` · ${visit.property_category}` : ''}
                  </p>
                  <p>
                    <strong>{formatVisitDate(visit.preferred_date)}</strong> at {visit.preferred_time}
                    {' · '}{visit.phone}
                  </p>
                  {visit.notes && <p>{visit.notes}</p>}
                  <p className="muted small">Requested {formatDateTime(visit.created_at)}</p>
                  {['pending', 'confirmed'].includes(visit.status) && (
                    <button
                      type="button"
                      className="btn btn-quiet danger"
                      disabled={busy === `visit-${visit.id}`}
                      onClick={() => cancelVisit(visit)}
                    >
                      {busy === `visit-${visit.id}` ? 'Cancelling…' : 'Cancel request'}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
