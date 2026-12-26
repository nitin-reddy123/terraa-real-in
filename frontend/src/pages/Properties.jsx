import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, PROPERTY_CATEGORIES } from '../api';
import PropertyCard from '../components/PropertyCard';
import { useFavouriteIds } from '../useFavourites';

const TYPES = [
  'Apartment', 'Villa', 'House', 'Plot', 'Agricultural Land',
  'Commercial', 'Office Space', 'Shop', 'Warehouse',
];

function TextFilter({ label, placeholder, value, onApply }) {
  return (
    <input
      key={`${label}-${value}`}
      placeholder={placeholder}
      defaultValue={value}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onApply(e.target.value.trim());
      }}
      onBlur={(e) => {
        const next = e.target.value.trim();
        if (next !== value) onApply(next);
      }}
      aria-label={label}
    />
  );
}

export default function Properties() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { favouriteIds, handleFavouriteChange } = useFavouriteIds();

  const rawPurpose = searchParams.get('purpose') || '';
  const purpose = ['buy', 'sell', 'invest'].includes(rawPurpose) ? rawPurpose : '';
  const category = searchParams.get('category') || '';
  const q = searchParams.get('q') || '';
  const area = searchParams.get('area') || '';
  const type = searchParams.get('type') || '';
  const village = searchParams.get('village') || '';
  const mandal = searchParams.get('mandal') || '';
  const district = searchParams.get('district') || '';
  const venture = searchParams.get('venture') || '';
  const roadFacing = searchParams.get('road_facing') || '';
  const minSquareYards = searchParams.get('minSquareYards') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const bedrooms = searchParams.get('bedrooms') || '';

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    const values = {
      purpose, category, q, area, type, village, mandal, district, venture,
      road_facing: roadFacing,
      minSquareYards,
      maxPrice,
      bedrooms,
    };
    Object.entries(values).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    api(`/api/properties?${params.toString()}`)
      .then((data) => { setProperties(data.properties); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [
    purpose, category, q, area, type, village, mandal, district, venture,
    roadFacing, minSquareYards, maxPrice, bedrooms,
  ]);

  function update(key, value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    setSearchParams(next);
  }

  const heading = category
    || (purpose === 'buy'
      ? 'Properties for sale'
      : purpose === 'sell'
        ? 'Sell listings'
        : purpose === 'invest'
          ? 'Investment properties'
          : 'All properties');

  return (
    <main className="section">
      <h1 className="page-title">{heading}</h1>
      <p className="page-sub">
        Buy, Sell and Invest{area ? ` · ${area}` : ''}{district ? ` · ${district}` : ''}
      </p>

      <div className="filters">
        <TextFilter
          label="Search"
          placeholder="Search location, village, venture or keyword"
          value={q}
          onApply={(value) => update('q', value)}
        />
        <select value={purpose} onChange={(e) => update('purpose', e.target.value)} aria-label="Purpose">
          <option value="">Buy, Sell &amp; Invest</option>
          <option value="buy">Buy</option>
          <option value="sell">Sell</option>
          <option value="invest">Invest</option>
        </select>
        <select value={category} onChange={(e) => update('category', e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {PROPERTY_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <TextFilter label="Village" placeholder="Village" value={village} onApply={(value) => update('village', value)} />
        <TextFilter label="Mandal" placeholder="Mandal" value={mandal} onApply={(value) => update('mandal', value)} />
        <TextFilter label="District" placeholder="District" value={district} onApply={(value) => update('district', value)} />
        <TextFilter label="Venture" placeholder="Venture name" value={venture} onApply={(value) => update('venture', value)} />
        <select value={roadFacing} onChange={(e) => update('road_facing', e.target.value)} aria-label="Road facing">
          <option value="">Any facing</option>
          {['East', 'West', 'North', 'South', 'North-East', 'North-West', 'South-East', 'South-West'].map((facing) => (
            <option key={facing} value={facing}>{facing} facing</option>
          ))}
        </select>
        <select value={type} onChange={(e) => update('type', e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={minSquareYards} onChange={(e) => update('minSquareYards', e.target.value)} aria-label="Minimum square yards">
          <option value="">Any sq.yd</option>
          <option value="100">100+ sq.yd</option>
          <option value="200">200+ sq.yd</option>
          <option value="500">500+ sq.yd</option>
          <option value="1000">1000+ sq.yd</option>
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
          <option value="10000000">Up to ₹1 Cr</option>
          <option value="20000000">Up to ₹2 Cr</option>
          <option value="35000000">Up to ₹3.5 Cr</option>
          <option value="70000000">Up to ₹7 Cr</option>
        </select>
      </div>

      {loading && <p className="muted">Loading properties…</p>}
      {error && <p className="error">{error}</p>}
      {!loading && !error && properties.length === 0 && (
        <p className="muted">No properties match your search yet. Try removing a filter.</p>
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
