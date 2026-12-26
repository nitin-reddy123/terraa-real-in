import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatPrice } from '../api';
import { useAuth } from '../AuthContext';
import { useFavouriteIds } from '../useFavourites';

export default function PropertyDetail() {
  const { id } = useParams();
  const [property, setProperty] = useState(null);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const navigate = useNavigate();
  const { favouriteIds, handleFavouriteChange } = useFavouriteIds();
  const isFavourite = favouriteIds.has(Number(id));

  useEffect(() => {
    api(`/api/properties/${id}`)
      .then((data) => setProperty(data.property))
      .catch((err) => setError(err.message));
  }, [id]);

  async function toggleFavourite() {
    if (!user) { navigate('/login'); return; }
    try {
      if (isFavourite) {
        await api(`/api/favourites/${id}`, { method: 'DELETE' });
        handleFavouriteChange(Number(id), false);
      } else {
        await api(`/api/favourites/${id}`, { method: 'POST' });
        handleFavouriteChange(Number(id), true);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  if (error) return <main className="section"><p className="error">{error}</p></main>;
  if (!property) return <main className="section"><p className="muted">Loading…</p></main>;

  return (
    <main className="section detail">
      <Link to="/properties" className="text-link">← Back to homes</Link>
      {property.image_url && (
        <img className="detail-img" src={property.image_url} alt={property.title} />
      )}
      <div className="detail-head">
        <div>
          <p className="card-area">{property.area}, {property.city} · {property.purpose === 'rent' ? 'For rent' : property.purpose === 'invest' ? 'For investment' : 'For sale'}</p>
          <h1 className="page-title">{property.title}</h1>
        </div>
        <p className="detail-price">{formatPrice(property)}</p>
      </div>
      <p className="detail-meta">
        {property.bedrooms > 0 && <span>{property.bedrooms} Bedrooms</span>}
        {property.bathrooms > 0 && <span>{property.bathrooms} Bathrooms</span>}
        {property.size_sqft > 0 && <span>{property.size_sqft.toLocaleString('en-IN')} sq.ft</span>}
        <span>{property.type}</span>
      </p>
      <p className="detail-desc">{property.description}</p>
      <div className="detail-actions">
        <Link className="btn btn-primary" to={`/contact?property=${property.id}`}>
          Enquire about this home
        </Link>
        <button className="btn btn-quiet" onClick={toggleFavourite}>
          {isFavourite ? '♥ Saved' : '♡ Save to favourites'}
        </button>
      </div>
    </main>
  );
}
