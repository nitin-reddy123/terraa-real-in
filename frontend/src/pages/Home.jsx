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
        <p className="eyebrow">Buy · Sell · Invest</p>
        <h1>Find the right<br />property for you.</h1>
        <p className="hero-sub">
          Terraa Real.in helps you buy, sell and invest in open plots, agricultural lands,
          commercial and residential properties — calmly, and without the clutter.
        </p>
        <form className="search" onSubmit={handleSearch}>
          <div className="search-toggle" role="tablist" aria-label="Purpose">
            <button type="button" className={purpose === 'buy' ? 'on' : ''} onClick={() => setPurpose('buy')}>Buy</button>
            <button type="button" className={purpose === 'invest' ? 'on' : ''} onClick={() => setPurpose('invest')}>Invest</button>
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search location, village, mandal or venture"
            aria-label="Search properties"
          />
          <button className="btn btn-primary" type="submit">Search</button>
        </form>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Featured properties</h2>
          <Link to="/properties" className="text-link">View all properties →</Link>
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
          <p>Open plots, agricultural lands, commercial and residential properties with clear site details.</p>
          <Link to="/properties?purpose=buy" className="text-link">Browse properties for sale →</Link>
        </div>
        <div>
          <h3>Sell</h3>
          <p>Tell us about your property. We will help you price it and find the right buyer.</p>
          <Link to="/sell" className="text-link">Sell with Terraa Real.in →</Link>
        </div>
        <div>
          <h3>Invest</h3>
          <p>Plots, lands and properties chosen for steady, long-term value.</p>
          <Link to="/properties?purpose=invest" className="text-link">Browse investments →</Link>
        </div>
      </section>
    </main>
  );
}
