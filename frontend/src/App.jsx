import { Navigate, Route, Routes } from 'react-router-dom';
import Nav from './components/Nav';
import Logo from './components/Logo';
import Chatbot from './components/Chatbot';
import CursorGlow from './components/CursorGlow';
import Home from './pages/Home';
import Properties from './pages/Properties';
import PropertyDetail from './pages/PropertyDetail';
import Login from './pages/Login';
import Register from './pages/Register';
import CustomerPanel from './pages/CustomerPanel';
import Contact from './pages/Contact';
import Admin from './pages/Admin';

export default function App() {
  return (
    <div className="app">
      <CursorGlow />
      <Nav />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/properties" element={<Properties />} />
        <Route path="/properties/:id" element={<PropertyDetail />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/customer-panel" element={<CustomerPanel />} />
        <Route path="/favourites" element={<Navigate to="/customer-panel#favourites" replace />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/sell" element={<Contact sellMode />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
      <footer className="footer">
        <Logo />
        <p className="footer-tagline">BUY&nbsp;&nbsp;|&nbsp;&nbsp;SELL&nbsp;&nbsp;|&nbsp;&nbsp;INVEST</p>
        <p className="muted">Open plots, agricultural lands, commercial and residential properties — Buy, Sell, Invest.</p>
        <p className="muted small">Sample listings shown for demonstration.</p>
      </footer>
      <Chatbot />
    </div>
  );
}
