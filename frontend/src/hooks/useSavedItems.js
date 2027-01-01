import { useCallback, useEffect, useState } from 'react';
import { getBackendCapabilities, studentApi } from '../api/client.js';

const STORAGE_KEY = 'aasha-sm-study-hub:saved-items:v1';

function readLocalSavedItems() {
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function useSavedItems(authenticatedUser = null) {
  const [items, setItems] = useState(readLocalSavedItems);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Private browsing or full quota should not break reading pages.
    }
  }, [items]);

  useEffect(() => {
    if (!authenticatedUser) return undefined;
    let active = true;
    (async () => {
      setSyncing(true);
      try {
        const caps = await getBackendCapabilities();
        if (!caps.firebaseAdminConfigured) return;
        const localItems = readLocalSavedItems();
        if (localItems.length) {
          const { data } = await studentApi.syncSavedItems(localItems);
          if (active && Array.isArray(data.items)) setItems(data.items);
        } else {
          const { data } = await studentApi.getSavedItems();
          if (active && Array.isArray(data.items)) setItems(data.items);
        }
      } catch {
        // Retain local items cleanly if Firestore backend is temporarily unreachable.
      } finally {
        if (active) setSyncing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authenticatedUser?.uid]);

  const saveItem = useCallback(
    (item) => {
      const nextEntry = { ...item, savedAt: Date.now() };
      setItems((current) => [nextEntry, ...current.filter((saved) => saved.id !== item.id)]);
      if (authenticatedUser) {
        getBackendCapabilities().then((caps) => {
          if (!caps.firebaseAdminConfigured) return;
          studentApi
            .saveItem(nextEntry)
            .then(({ data }) => {
              if (Array.isArray(data.items)) setItems(data.items);
            })
            .catch(() => {});
        });
      }
    },
    [authenticatedUser],
  );

  const removeItem = useCallback(
    (id) => {
      setItems((current) => current.filter((item) => item.id !== id));
      if (authenticatedUser) {
        getBackendCapabilities().then((caps) => {
          if (!caps.firebaseAdminConfigured) return;
          studentApi
            .removeSavedItem(id)
            .then(({ data }) => {
              if (Array.isArray(data.items)) setItems(data.items);
            })
            .catch(() => {});
        });
      }
    },
    [authenticatedUser],
  );

  const resetItems = useCallback(() => {
    setItems([]);
    if (authenticatedUser) {
      getBackendCapabilities().then((caps) => {
        if (!caps.firebaseAdminConfigured) return;
        studentApi.clearSavedItems().catch(() => {});
      });
    }
  }, [authenticatedUser]);

  const isSaved = useCallback((id) => items.some((item) => item.id === id), [items]);

  return { items, syncing, saveItem, removeItem, resetItems, isSaved };
}
