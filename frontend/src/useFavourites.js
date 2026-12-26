import { useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './AuthContext';

// Loads the logged-in user's favourite property ids so hearts show correctly.
export function useFavouriteIds() {
  const { user } = useAuth();
  const [ids, setIds] = useState(() => new Set());

  useEffect(() => {
    if (!user) { setIds(new Set()); return; }
    api('/api/favourites')
      .then((data) => setIds(new Set(data.properties.map((p) => p.id))))
      .catch(() => setIds(new Set()));
  }, [user]);

  function handleChange(id, isFavourite) {
    setIds((prev) => {
      const next = new Set(prev);
      if (isFavourite) next.add(id); else next.delete(id);
      return next;
    });
  }

  return { favouriteIds: ids, handleFavouriteChange: handleChange };
}
