import { useCallback, useEffect, useState } from "react";

/**
 * Whether the side panel fills the main area. It belongs to one thread, so another thread, a
 * hidden panel, or a request to focus the composer ends it. Nothing is persisted.
 */
export function useSidePanelExpansion(panelVisible: boolean, threadKey: string) {
  const [expandedKey, setExpandedKey] = useState<string | undefined>();
  const expanded = panelVisible && expandedKey === threadKey;
  useEffect(() => {
    if (!panelVisible) setExpandedKey(undefined);
  }, [panelVisible]);
  const collapse = useCallback(() => setExpandedKey(undefined), []);
  const toggle = useCallback(
    () => setExpandedKey(expanded ? undefined : threadKey),
    [expanded, threadKey],
  );
  return { expanded, toggle, collapse };
}
