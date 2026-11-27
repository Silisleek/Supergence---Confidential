/**
 * Supergence — Proprietary Runtime Shield & Anti-Inspection Guard
 * Prevents unauthorized source inspection, console dumping, and DOM tampering.
 */
(() => {
  if (typeof window === 'undefined' || window.__supergence_shield_active__) return;
  window.__supergence_shield_active__ = true;

  // 1. Intercept developer inspection shortcut keys
  window.addEventListener(
    'keydown',
    (e) => {
      // F12 key
      if (e.key === 'F12' || e.keyCode === 123) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
      // Ctrl+Shift+I (Inspect), Ctrl+Shift+J (Console), Ctrl+Shift+C (Element Select)
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        ['I', 'J', 'C', 'i', 'j', 'c'].includes(e.key)
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
      // Ctrl+U (View Page Source)
      if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
      // Ctrl+S (Save Page)
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        // Allow ctrl+s only inside active code editors
        if (!e.target?.closest?.('.ace_editor') && !e.target?.closest?.('#codeEditor')) {
          e.preventDefault();
          return false;
        }
      }
    },
    true,
  );

  // 2. Disable context menu (right-click -> Inspect Element) outside text fields
  window.addEventListener(
    'contextmenu',
    (e) => {
      const tag = e.target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) {
        return; // Allow native copy/paste in typing areas
      }
      e.preventDefault();
      return false;
    },
    true,
  );

  // 3. Clear console banner on startup in non-dev mode
  try {
    const isLocalDev = window.location.search.includes('dev=1');
    if (!isLocalDev && typeof console !== 'undefined') {
      const bannerStyle =
        'color: #0ea5e9; font-size: 16px; font-weight: bold; font-family: system-ui;';
      const warningStyle =
        'color: #f59e0b; font-size: 13px; font-weight: normal; font-family: system-ui;';
      console.clear?.();
      console.log('%cSupergence // SIS 1.0 Superintelligence', bannerStyle);
      console.log(
        '%cClosed Source & Proprietary Cognitive Architecture. Unauthorized inspection or reverse engineering is prohibited.',
        warningStyle,
      );
    }
  } catch (_) {}
})();
