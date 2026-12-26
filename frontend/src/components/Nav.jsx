import { Link, NavLink, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import { useAuth } from '../AuthContext';

export default function Nav() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/');
  }

  return (
    <header className="nav">
      <Logo />
      <nav className="nav-links">
        <NavLink to="/properties?purpose=buy">Buy</NavLink>
        <NavLink to="/properties?purpose=rent">Rent</NavLink>
        <NavLink to="/sell">Sell</NavLink>
        <NavLink to="/properties?purpose=invest">Invest</NavLink>
        <NavLink to="/contact">Contact</NavLink>
        {user && <NavLink to="/favourites">Favourites</NavLink>}
        {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
      </nav>
      <div className="nav-actions">
        {user ? (
          <>
            <span className="nav-user">{user.name}</span>
            <button className="btn btn-quiet" onClick={handleLogout}>Log out</button>
          </>
        ) : (
          <>
            <Link className="nav-login" to="/login">Log in</Link>
            <Link className="btn btn-primary" to="/register">Sign up</Link>
          </>
        )}
      </div>
    </header>
  );
}
