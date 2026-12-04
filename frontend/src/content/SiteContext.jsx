import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { defaultContent } from './defaultContent.js';
import { deepMerge, filled } from '../lib/merge.js';

const SiteContext = createContext(null);

/** Loads defaultContent.js immediately and merges any saved overrides from /api/content. */
export function SiteProvider({ children }) {
  const [overrides, setOverrides] = useState(null);

  const reloadContent = useCallback(async () => {
    try {
      const res = await fetch('/api/content', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok) setOverrides(data.content || null);
    } catch { /* offline or static preview: keep defaultContent */ }
  }, []);

  useEffect(() => { reloadContent(); }, [reloadContent]);

  const content = useMemo(() => deepMerge(defaultContent, overrides), [overrides]);
  const value = useMemo(() => ({
    content,
    overrides,
    setOverrides,
    reloadContent,
    ready: true,
    showPlaceholders: !!content.settings?.showPlaceholders,
  }), [content, overrides, reloadContent]);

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
