import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  formatPrice,
  propertyImages,
  propertyMapsUrl,
  propertyPurposeLabel,
} from '../api';
import { useAuth } from '../AuthContext';

// One calm property card: first working site image, clickable Maps
// location, category and price. The card itself is not one big link, so
// the Maps link and favourite button are never nested inside an anchor.
export default function PropertyCard({ property, isFavourite, onFavouriteChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const images = propertyImages(property);
  const imageKey = images.join('|');
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => { setImageIndex(0); }, [property.id, imageKey]);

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

  const currentImage = images[imageIndex];
  const squareYards = Number(property.total_square_yards) || 0;
  const locationText = [property.location_name || property.area, property.village, property.district]
    .filter(Boolean)
    .filter((value, index, all) => all.indexOf(value) === index)
    .join(', ');
  const mapsUrl = propertyMapsUrl(property);
  const meta = [
    propertyPurposeLabel(property),
    property.category,
    property.bedrooms > 0 ? `${property.bedrooms} BHK` : '',
    squareYards > 0 ? `${squareYards.toLocaleString('en-IN')} sq.yd` : '',
    property.road_facing ? `${property.road_facing} facing` : '',
    property.type,
    property.size_sqft > 0 ? `${Number(property.size_sqft).toLocaleString('en-IN')} sq.ft` : '',
  ].filter(Boolean);

  return (
    <article className="card">
      <div className="card-media">
        <Link to={`/properties/${property.id}`} aria-label={`View ${property.title}`}>
          {currentImage
            ? (
              <img
                src={currentImage}
                alt={property.title}
                loading="lazy"
                onError={() => setImageIndex((index) => index + 1)}
              />
            )
            : <div className="card-media-empty" aria-hidden="true" />}
        </Link>
        <button
          type="button"
          className={`heart ${isFavourite ? 'heart-on' : ''}`}
          onClick={toggleFavourite}
          aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
        >
          {isFavourite ? '♥' : '♡'}
        </button>
      </div>
      <div className="card-body">
        {locationText && (
          <p className="card-area">
            {mapsUrl ? (
              <a
                className="maps-link"
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${locationText} in Google Maps`}
                title="Open in Google Maps"
              >
                📍 {locationText}
              </a>
            ) : locationText}
          </p>
        )}
        <h3 className="card-title">
          <Link to={`/properties/${property.id}`}>{property.title}</Link>
        </h3>
        <p className="card-meta">{meta.join(' · ')}</p>
        <p className="card-price">{formatPrice(property)}</p>
      </div>
    </article>
  );
}
