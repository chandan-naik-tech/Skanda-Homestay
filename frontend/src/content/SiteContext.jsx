import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { defaultContent } from './defaultContent.js';
import { deepMerge, filled } from '../lib/merge.js';

const SiteContext = createContext(null);

/** Loads defaultContent.js immediately and merges saved overrides (/api/content) and live reviews (/api/reviews). */
export function SiteProvider({ children }) {
  const [overrides, setOverrides] = useState(null);
  const [dbReviews, setDbReviews] = useState([]);

  const reloadContent = useCallback(async () => {
    try {
      const res = await fetch('/api/content', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok) setOverrides(data.content || null);
    } catch { /* offline or static preview: keep defaultContent */ }
  }, []);

  const reloadReviews = useCallback(async () => {
    try {
      const res = await fetch('/api/reviews', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.reviews)) setDbReviews(data.reviews);
    } catch { /* offline or static preview: keep empty */ }
  }, []);

  useEffect(() => {
    reloadContent();
    reloadReviews();
  }, [reloadContent, reloadReviews]);

  const addReview = useCallback((review) => {
    if (!review) return;
    setDbReviews((prev) => [review, ...prev.filter((r) => String(r.id) !== String(review.id))]);
  }, []);

  const content = useMemo(() => deepMerge(defaultContent, overrides), [overrides]);
  const reviews = useMemo(() => {
    const manual = (content.reviews || []).filter((r) => filled(r.name) && filled(r.text));
    const live = dbReviews.filter((r) => filled(r.name) && filled(r.text));
    return [...live, ...manual];
  }, [content.reviews, dbReviews]);

  const value = useMemo(() => ({
    content,
    overrides,
    setOverrides,
    reloadContent,
    reviews,
    dbReviews,
    reloadReviews,
    addReview,
    ready: true,
    showPlaceholders: !!content.settings?.showPlaceholders,
  }), [content, overrides, reloadContent, reviews, dbReviews, reloadReviews, addReview]);

  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export const useSite = () => useContext(SiteContext);

/** Shows `children` (or the value) when filled; otherwise a dashed "Add ..." marker in setup mode, or nothing. */
export function Fill({ value, label, children, className = '' }) {
  const { showPlaceholders } = useSite();
  if (filled(value)) return <>{children ?? value}</>;
  if (!showPlaceholders) return null;
  return <span className={`todo ${className}`} title="Not added yet. Add this in defaultContent.js">Add {label}</span>;
}
