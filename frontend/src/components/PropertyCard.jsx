import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice, propertyImages } from '../api';
import { useAuth } from '../AuthContext';

// One calm property card: first site image, category, location and price.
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

  const firstImage = propertyImages(property)[0];
  const squareYards = Number(property.total_square_yards) || 0;
  const meta = [
    property.category,
    property.bedrooms > 0 ? `${property.bedrooms} BHK` : '',
    squareYards > 0 ? `${squareYards.toLocaleString('en-IN')} sq.yd` : '',
    property.road_facing ? `${property.road_facing} facing` : '',
    property.type,
    property.size_sqft > 0 ? `${Number(property.size_sqft).toLocaleString('en-IN')} sq.ft` : '',
  ].filter(Boolean);

  return (
    <Link to={`/properties/${property.id}`} className="card">
      <div className="card-media">
        {firstImage
          ? <img src={firstImage} alt={property.title} loading="lazy" />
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
        <p className="card-area">
          {[property.location_name || property.area, property.village, property.district]
            .filter(Boolean)
            .filter((value, index, all) => all.indexOf(value) === index)
            .join(', ')}
        </p>
        <h3 className="card-title">{property.title}</h3>
        <p className="card-meta">{meta.join(' · ')}</p>
        <p className="card-price">{formatPrice(property)}</p>
      </div>
    </Link>
  );
}
