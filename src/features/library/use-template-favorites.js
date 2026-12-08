import { useEffect, useState } from "react";

const FAVORITE_PREFIX = "ispine-template-favorite:";

function readFavorites() {
  const favorites = new Set();
  try {
    const storage = window.localStorage;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(FAVORITE_PREFIX) && storage.getItem(key) === "1") {
        favorites.add(key.slice(FAVORITE_PREFIX.length));
      }
    }
  } catch { /* A browser with restricted storage can still use favorites for this session. */ }
  return favorites;
}

function updateFavorite(favorites, id, saved) {
  if (favorites.has(id) === saved) return favorites;
  const next = new Set(favorites);
  if (saved) next.add(id);
  else next.delete(id);
  return next;
}

export function useTemplateFavorites() {
  const [favorites, setFavorites] = useState(readFavorites);

  useEffect(() => {
    function synchronize(event) {
      if (event.key !== null && !event.key.startsWith(FAVORITE_PREFIX)) return;
      try {
        const storage = window.localStorage;
        if (event.storageArea !== storage) return;
        if (event.key === null) {
          setFavorites(readFavorites());
        } else {
          const id = event.key.slice(FAVORITE_PREFIX.length);
          const saved = storage.getItem(event.key) === "1";
          setFavorites((previous) => updateFavorite(previous, id, saved));
        }
      } catch { /* Keep the current selection if storage becomes unavailable. */ }
    }

    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, []);

  function toggleFavorite(templateId) {
    const id = String(templateId);
    const key = `${FAVORITE_PREFIX}${id}`;
    const saved = !favorites.has(id);
    try {
      if (saved) window.localStorage.setItem(key, "1");
      else window.localStorage.removeItem(key);
    } catch { /* Keep the change in memory when the browser cannot persist it. */ }
    setFavorites((previous) => updateFavorite(previous, id, saved));
  }

  return { favorites, toggleFavorite };
}
