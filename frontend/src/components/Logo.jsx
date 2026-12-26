import { Link } from 'react-router-dom';

// Nitin's exact TERRAA REAL.IN logo (BUY | SELL | INVEST).
// The file lives at frontend/public/terraa-real-logo.jpg — replace that
// file if he ever sends a newer version.
export default function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Terraa Real.in home">
      <img src="/terraa-real-logo.jpg" alt="Terraa Real.in — Buy, Sell, Invest" className="logo-img" />
    </Link>
  );
}
