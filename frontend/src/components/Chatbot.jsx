import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, formatPrice, propertyImages, propertyLocation } from '../api';
import { useAuth } from '../AuthContext';
import { answerChatQuery, CHATBOT_SUGGESTIONS } from '../chatbot';

const WELCOME = {
  role: 'bot',
  text: 'Hello! I can help you find properties and explain Buy, Sell, Invest, enquiries, site visits and the Customer Panel.',
  properties: [],
  actions: [
    { label: 'Browse properties', to: '/properties' },
    { label: 'Contact Terraa', to: '/contact' },
  ],
};

export default function Chatbot() {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([WELCOME]);
  const [properties, setProperties] = useState([]);
  const [loadingProperties, setLoadingProperties] = useState(false);
  const [propertiesLoaded, setPropertiesLoaded] = useState(false);
  const [context, setContext] = useState({ filters: {}, offset: 0, lastSearch: false });
  const [brokenImages, setBrokenImages] = useState(() => new Set());
  const messagesRef = useRef(null);

  useEffect(() => {
    if (!open || propertiesLoaded || loadingProperties) return;
    setLoadingProperties(true);
    api('/api/properties')
      .then((data) => setProperties(data.properties || []))
      .catch(() => setProperties([]))
      .finally(() => { setLoadingProperties(false); setPropertiesLoaded(true); });
  }, [open, propertiesLoaded, loadingProperties]);

  useEffect(() => {
    const element = messagesRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, open]);

  if (location.pathname.startsWith('/admin')) return null;

  async function ensureProperties() {
    if (propertiesLoaded) return properties;
    try {
      const data = await api('/api/properties');
      const loaded = data.properties || [];
      setProperties(loaded);
      setPropertiesLoaded(true);
      return loaded;
    } catch {
      return [];
    }
  }

  async function ask(question) {
    const cleanQuestion = String(question || '').trim();
    if (!cleanQuestion || loadingProperties) return;
    setInput('');
    setMessages((current) => [...current, { role: 'user', text: cleanQuestion }]);
    const publicProperties = await ensureProperties();
    const answer = answerChatQuery(cleanQuestion, publicProperties, user, context);
    setContext(answer.context || context);
    setMessages((current) => [...current, {
      role: 'bot',
      text: answer.text,
      properties: answer.properties || [],
      actions: answer.actions || [],
      suggestions: answer.suggestions || [],
    }]);
  }

  function handleSubmit(e) {
    e.preventDefault();
    ask(input);
  }

  return (
    <div className="chatbot">
      {open && (
        <section className="chatbot-panel" aria-label="Terraa assistant">
          <div className="chatbot-head">
            <div>
              <strong>Terraa Assistant</strong>
              <span>Property help · Buy | Sell | Invest</span>
            </div>
            <button
              type="button"
              className="chatbot-close"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
            >
              ×
            </button>
          </div>

          <div className="chatbot-messages" ref={messagesRef}>
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`chat-message chat-message-${message.role}`}
              >
                <p>{message.text}</p>

                {message.properties?.length > 0 && (
                  <div className="chat-properties">
                    {message.properties.map((property) => {
                      const image = propertyImages(property).find((item) => !brokenImages.has(item));
                      return (
                        <Link
                          key={property.id}
                          className="chat-property"
                          to={`/properties/${property.id}`}
                          onClick={() => setOpen(false)}
                        >
                          {image
                            ? (
                              <img
                                src={image}
                                alt=""
                                loading="lazy"
                                onError={() => setBrokenImages(
                                  (previous) => new Set(previous).add(image),
                                )}
                              />
                            )
                            : <span className="chat-property-empty" />}
                          <span className="chat-property-body">
                            <strong>{property.title}</strong>
                            <span>{property.category} · {propertyLocation(property)}</span>
                            <span>
                              {[
                                property.total_square_yards > 0
                                  ? `${Number(property.total_square_yards).toLocaleString('en-IN')} sq.yd`
                                  : '',
                                property.road_facing ? `${property.road_facing} facing` : '',
                                property.bedrooms > 0 ? `${property.bedrooms} BHK` : '',
                              ].filter(Boolean).join(' · ')}
                            </span>
                            <b>{formatPrice(property)}</b>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {message.actions?.length > 0 && (
                  <div className="chat-actions">
                    {message.actions.map((action) => (
                      <Link
                        key={`${action.label}-${action.to}`}
                        className="chat-action"
                        to={action.to}
                        onClick={() => setOpen(false)}
                      >
                        {action.label}
                      </Link>
                    ))}
                  </div>
                )}

                {message.suggestions?.length > 0 && (
                  <div className="chat-suggestions">
                    {message.suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        className="chat-suggestion"
                        onClick={() => ask(suggestion)}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loadingProperties && (
              <div className="chat-message chat-message-bot"><p>Loading current properties…</p></div>
            )}
          </div>

          <div className="chatbot-suggestions">
            <p>Suggested questions</p>
            <div className="chat-suggestions">
              {CHATBOT_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="chat-suggestion"
                  onClick={() => ask(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <form className="chatbot-form" onSubmit={handleSubmit}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about a property…"
              aria-label="Ask Terraa Assistant"
            />
            <button type="submit" disabled={loadingProperties || !input.trim()}>Send</button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="chatbot-button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        {open ? 'Close chat' : 'Chat with Terraa'}
      </button>
    </div>
  );
}
