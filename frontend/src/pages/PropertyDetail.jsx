import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api, formatPrice, propertyImages, propertyLocation, propertyMapsUrl,
} from '../api';
import { useAuth } from '../AuthContext';
import { useFavouriteIds } from '../useFavourites';
import SiteVisitForm from '../components/SiteVisitForm';

function Fact({ label, value }) {
  if (value === '' || value === null || value === undefined || value === 0) return null;
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export default function PropertyDetail() {
  const { id } = useParams();
  const [property, setProperty] = useState(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [brokenImages, setBrokenImages] = useState(() => new Set());
  const [error, setError] = useState('');
  const { user } = useAuth();
  const navigate = useNavigate();
  const { favouriteIds, handleFavouriteChange } = useFavouriteIds();
  const isFavourite = favouriteIds.has(Number(id));

  useEffect(() => {
    setSelectedImage(0);
    setBrokenImages(new Set());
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

  const images = propertyImages(property);
  const workingImages = images.filter((image) => !brokenImages.has(image));
  const currentImage = workingImages.includes(images[selectedImage])
    ? images[selectedImage]
    : workingImages[0];
  const mapsUrl = propertyMapsUrl(property);
  const purposeText = property.purpose === 'invest'
    ? 'For investment'
    : property.purpose === 'sell'
      ? 'Sell listing'
      : 'For sale';
  function markBroken(image) {
    setBrokenImages((previous) => new Set(previous).add(image));
  }
  const squareYards = Number(property.total_square_yards) || 0;

  return (
    <main className="section detail">
      <Link to="/properties" className="text-link">← Back to properties</Link>

      <div className="gallery">
        {currentImage
          ? (
            <img
              className="detail-img"
              src={currentImage}
              alt={property.title}
              onError={() => markBroken(currentImage)}
            />
          )
          : <div className="detail-img detail-img-empty" aria-hidden="true" />}
        {workingImages.length > 1 && (
          <div className="gallery-thumbs" aria-label="Site images">
            {images.map((image, index) => (brokenImages.has(image) ? null : (
              <button
                key={`${image}-${index}`}
                type="button"
                className={image === currentImage ? 'thumb thumb-on' : 'thumb'}
                onClick={() => setSelectedImage(index)}
                aria-label={`Show site image ${index + 1}`}
              >
                <img src={image} alt="" loading="lazy" onError={() => markBroken(image)} />
              </button>
            )))}
          </div>
        )}
      </div>

      <div className="detail-head">
        <div>
          <p className="card-area">
            {property.category} · {mapsUrl ? (
              <a
                className="maps-link"
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${propertyLocation(property)} in Google Maps`}
                title="Open in Google Maps"
              >
                📍 {propertyLocation(property)}
              </a>
            ) : propertyLocation(property)} · {purposeText}
          </p>
          <h1 className="page-title">{property.title}</h1>
        </div>
        <p className="detail-price">{formatPrice(property)}</p>
      </div>

      <p className="detail-meta">
        <span>{property.category}</span>
        <span>{property.type}</span>
        {squareYards > 0 && <span>{squareYards.toLocaleString('en-IN')} sq.yd</span>}
        {property.road_facing && <span>{property.road_facing} facing</span>}
        {property.bedrooms > 0 && <span>{property.bedrooms} Bedrooms</span>}
        {property.bathrooms > 0 && <span>{property.bathrooms} Bathrooms</span>}
        {property.size_sqft > 0 && <span>{Number(property.size_sqft).toLocaleString('en-IN')} sq.ft</span>}
      </p>

      <section className="detail-section">
        <h2>Plot &amp; property details</h2>
        <dl className="facts">
          <Fact label="Category" value={property.category} />
          <Fact label="Type" value={property.type} />
          <Fact label="Plot size" value={property.plot_size} />
          <Fact label="Total square yards" value={squareYards > 0 ? squareYards.toLocaleString('en-IN') : ''} />
          <Fact label="Road facing" value={property.road_facing} />
          <Fact label="Road size" value={property.road_size} />
          <Fact label="Venture name" value={property.venture_name} />
          <Fact label="Built-up size" value={property.size_sqft > 0 ? `${Number(property.size_sqft).toLocaleString('en-IN')} sq.ft` : ''} />
        </dl>
      </section>

      <section className="detail-section">
        <h2>Location</h2>
        <dl className="facts">
          <Fact label="Location name" value={property.location_name || property.area} />
          <Fact label="Area / locality" value={property.area} />
          <Fact label="Village" value={property.village} />
          <Fact label="Mandal" value={property.mandal} />
          <Fact label="District" value={property.district} />
          <Fact label="State" value={property.state} />
          <Fact label="City" value={property.city} />
        </dl>
        {mapsUrl && (
          <p className="maps-action">
            <a
              className="btn btn-quiet"
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${propertyLocation(property)} in Google Maps`}
            >
              📍 Open in Google Maps
            </a>
          </p>
        )}
      </section>

      {(property.national_highway_distance || property.service_road_distance
        || property.outer_ring_road_distance || property.regional_ring_road_distance) && (
        <section className="detail-section">
          <h2>Road access</h2>
          <dl className="facts">
            <Fact label="National Highway" value={property.national_highway_distance} />
            <Fact label="Service Road" value={property.service_road_distance} />
            <Fact label="Outer Ring Road" value={property.outer_ring_road_distance} />
            <Fact label="Regional Ring Road" value={property.regional_ring_road_distance} />
          </dl>
        </section>
      )}

      {property.description && (
        <section className="detail-section">
          <h2>Site description</h2>
          <p className="detail-desc">{property.description}</p>
        </section>
      )}

      <section className="detail-section site-visit-section">
        <h2>Request a site visit</h2>
        <p className="muted">Choose a preferred date and time. Terraa Real.in will confirm your visit.</p>
        <SiteVisitForm fixedProperty={property} compact />
      </section>

      <div className="detail-actions">
        <Link className="btn btn-primary" to={`/contact?property=${property.id}`}>
          Enquire about this property
        </Link>
        <button className="btn btn-quiet" onClick={toggleFavourite}>
          {isFavourite ? '♥ Saved' : '♡ Save to favourites'}
        </button>
      </div>
    </main>
  );
}
