import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import PropertyCard from '../components/PropertyCard';
import { useFavouriteIds } from '../useFavourites';

export default function Home() {
  const [featured, setFeatured] = useState([]);
  const [query, setQuery] = useState('');
  const [purpose, setPurpose] = useState('buy');
  const navigate = useNavigate();
  const { favouriteIds, handleFavouriteChange } = useFavouriteIds();

  useEffect(() => {
    api('/api/properties?featured=1')
      .then((data) => setFeatured(data.properties.slice(0, 3)))
      .catch(() => setFeatured([]));
  }, []);

  function handleSearch(e) {
    e.preventDefault();
    const params = new URLSearchParams({ purpose });
    if (query.trim()) params.set('q', query.trim());
    navigate(`/properties?${params.toString()}`);
  }

  return (
    <main>
      <section className="hero">
        <p className="eyebrow">Hyderabad real estate</p>
        <h1>Find a home that<br />feels like yours.</h1>
        <p className="hero-sub">
          Terraa Real.in helps you buy, sell, rent and invest in homes across Hyderabad — calmly,
          and without the clutter.
        </p>
        <form className="search" onSubmit={handleSearch}>
          <div className="search-toggle" role="tablist" aria-label="Purpose">
            <button type="button" className={purpose === 'buy' ? 'on' : ''} onClick={() => setPurpose('buy')}>Buy</button>
            <button type="button" className={purpose === 'rent' ? 'on' : ''} onClick={() => setPurpose('rent')}>Rent</button>
            <button type="button" className={purpose === 'invest' ? 'on' : ''} onClick={() => setPurpose('invest')}>Invest</button>
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by area — try Kokapet or Madhapur"
            aria-label="Search by area"
          />
          <button className="btn btn-primary" type="submit">Search</button>
        </form>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Featured homes</h2>
          <Link to="/properties" className="text-link">View all homes →</Link>
        </div>
        <div className="grid">
          {featured.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              isFavourite={favouriteIds.has(p.id)}
              onFavouriteChange={handleFavouriteChange}
            />
          ))}
        </div>
      </section>

      <section className="section services">
        <div>
          <h3>Buy</h3>
          <p>Homes and plots across Hyderabad, with honest details and no pressure.</p>
          <Link to="/properties?purpose=buy" className="text-link">Browse homes for sale →</Link>
        </div>
        <div>
          <h3>Sell</h3>
          <p>Tell us about your property. We will help you price it and find the right buyer.</p>
          <Link to="/sell" className="text-link">Sell with Terraa Real.in →</Link>
        </div>
        <div>
          <h3>Invest</h3>
          <p>Plots and rental-ready homes chosen for steady, long-term value.</p>
          <Link to="/properties?purpose=invest" className="text-link">Browse investments →</Link>
        </div>
        <div>
          <h3>Rent</h3>
          <p>Simple rentals near work, metro and schools — ready to move in.</p>
          <Link to="/properties?purpose=rent" className="text-link">Browse rentals →</Link>
        </div>
      </section>
    </main>
  );
}
