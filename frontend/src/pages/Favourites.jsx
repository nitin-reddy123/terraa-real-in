import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import PropertyCard from '../components/PropertyCard';

export default function Favourites() {
  const { user } = useAuth();
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    api('/api/favourites')
      .then((data) => setProperties(data.properties))
      .catch(() => setProperties([]))
      .finally(() => setLoading(false));
  }, [user]);

  function handleChange(id, isFavourite) {
    if (!isFavourite) setProperties((prev) => prev.filter((p) => p.id !== id));
  }

  if (!user) {
    return (
      <main className="section narrow">
        <h1 className="page-title">Your favourites</h1>
        <p className="page-sub">Log in to save homes you like.</p>
        <Link className="btn btn-primary" to="/login">Log in</Link>
      </main>
    );
  }

  return (
    <main className="section">
      <h1 className="page-title">Your favourites</h1>
      <p className="page-sub">Homes you have saved.</p>
      {loading && <p className="muted">Loading…</p>}
      {!loading && properties.length === 0 && (
        <p className="muted">
          Nothing saved yet. Tap the heart on any home to keep it here.{' '}
          <Link to="/properties" className="text-link">Browse homes →</Link>
        </p>
      )}
      <div className="grid">
        {properties.map((p) => (
          <PropertyCard key={p.id} property={p} isFavourite onFavouriteChange={handleChange} />
        ))}
      </div>
    </main>
  );
}
