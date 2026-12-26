import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice } from '../api';
import { useAuth } from '../AuthContext';

// One calm property card: photo, title, area, price, and a heart to save it.
export default function PropertyCard({ property, isFavourite, onFavouriteChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  async function toggleFavourite(e) {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      if (isFavourite) {
        await api(`/api/favourites/${property.id}`, { method: 'DELETE' });
        onFavouriteChange?.(property.id, false);
      } else {
        await api(`/api/favourites/${property.id}`, { method: 'POST' });
        onFavouriteChange?.(property.id, true);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <Link to={`/properties/${property.id}`} className="card">
      <div className="card-media">
        {property.image_url
          ? <img src={property.image_url} alt={property.title} loading="lazy" />
          : <div className="card-media-empty" />}
        <button
          className={`heart ${isFavourite ? 'heart-on' : ''}`}
          onClick={toggleFavourite}
          aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
        >
          {isFavourite ? '♥' : '♡'}
        </button>
      </div>
      <div className="card-body">
        <p className="card-area">{property.area}, {property.city}</p>
        <h3 className="card-title">{property.title}</h3>
        <p className="card-meta">
          {property.bedrooms > 0 && <>{property.bedrooms} BHK · </>}
          {property.type}
          {property.size_sqft > 0 && <> · {property.size_sqft.toLocaleString('en-IN')} sq.ft</>}
        </p>
        <p className="card-price">{formatPrice(property)}</p>
      </div>
    </Link>
  );
}
