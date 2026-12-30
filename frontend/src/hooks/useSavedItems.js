import { useEffect, useState } from 'react';

const STORAGE_KEY = 'aasha-sm-study-hub:saved-items:v1';

function readSavedItems() {
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function useSavedItems() {
  const [items, setItems] = useState(readSavedItems);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Private browsing or a full storage quota should not break reading pages.
    }
  }, [items]);

  const saveItem = (item) => setItems((current) => [
    { ...item, savedAt: Date.now() },
    ...current.filter((saved) => saved.id !== item.id),
  ]);
  const removeItem = (id) => setItems((current) => current.filter((item) => item.id !== id));
  const resetItems = () => setItems([]);
  const isSaved = (id) => items.some((item) => item.id === id);

  return { items, saveItem, removeItem, resetItems, isSaved };
}

