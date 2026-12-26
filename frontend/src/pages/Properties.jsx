import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import PropertyCard from '../components/PropertyCard';
import { useFavouriteIds } from '../useFavourites';

const AREAS = ['Banjara Hills', 'Jubilee Hills', 'Madhapur', 'Kokapet', 'Gachibowli',
  'Nanakramguda', 'Tellapur', 'Himayat Nagar', 'Kondapur', 'Financial District'];
const TYPES = ['Apartment', 'Villa', 'House', 'Plot'];

export default function Properties() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { favouriteIds, handleFavouriteChange } = useFavouriteIds();

  const purpose = searchParams.get('purpose') || '';
  const q = searchParams.get('q') || '';
  const area = searchParams.get('area') || '';
  const type = searchParams.get('type') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const bedrooms = searchParams.get('bedrooms') || '';

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (purpose) params.set('purpose', purpose);
    if (q) params.set('q', q);
    if (area) params.set('area', area);
    if (type) params.set('type', type);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (bedrooms) params.set('bedrooms', bedrooms);
    api(`/api/properties?${params.toString()}`)
      .then((data) => { setProperties(data.properties); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [purpose, q, area, type, maxPrice, bedrooms]);

  function update(key, value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    setSearchParams(next);
  }

  const heading = purpose === 'rent' ? 'Homes for rent' : purpose === 'buy' ? 'Homes for sale' : purpose === 'invest' ? 'Investment properties' : 'All homes';

  return (
    <main className="section">
      <h1 className="page-title">{heading}</h1>
      <p className="page-sub">In Hyderabad{area ? ` · ${area}` : ''}</p>

      <div className="filters">
        <input
          placeholder="Search area or keyword"
          defaultValue={q}
          onKeyDown={(e) => { if (e.key === 'Enter') update('q', e.target.value.trim()); }}
          aria-label="Search"
        />
        <select value={purpose} onChange={(e) => update('purpose', e.target.value)} aria-label="Purpose">
          <option value="">Buy, Rent &amp; Invest</option>
          <option value="buy">Buy</option>
          <option value="rent">Rent</option>
          <option value="invest">Invest</option>
        </select>
        <select value={area} onChange={(e) => update('area', e.target.value)} aria-label="Area">
          <option value="">All areas</option>
          {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={type} onChange={(e) => update('type', e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={bedrooms} onChange={(e) => update('bedrooms', e.target.value)} aria-label="Bedrooms">
          <option value="">Any BHK</option>
          <option value="1">1+ BHK</option>
          <option value="2">2+ BHK</option>
          <option value="3">3+ BHK</option>
          <option value="4">4+ BHK</option>
        </select>
        <select value={maxPrice} onChange={(e) => update('maxPrice', e.target.value)} aria-label="Budget">
          <option value="">Any budget</option>
          {purpose === 'rent' ? (
            <>
              <option value="25000">Up to ₹25k / month</option>
              <option value="45000">Up to ₹45k / month</option>
              <option value="70000">Up to ₹70k / month</option>
            </>
          ) : (
            <>
              <option value="10000000">Up to ₹1 Cr</option>
              <option value="20000000">Up to ₹2 Cr</option>
              <option value="35000000">Up to ₹3.5 Cr</option>
              <option value="70000000">Up to ₹7 Cr</option>
            </>
          )}
        </select>
      </div>

      {loading && <p className="muted">Loading homes…</p>}
      {error && <p className="error">{error}</p>}
      {!loading && !error && properties.length === 0 && (
        <p className="muted">No homes match your search yet. Try removing a filter.</p>
      )}
      <div className="grid">
        {properties.map((p) => (
          <PropertyCard
            key={p.id}
            property={p}
            isFavourite={favouriteIds.has(p.id)}
            onFavouriteChange={handleFavouriteChange}
          />
        ))}
      </div>
    </main>
  );
}
