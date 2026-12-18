/**
 * Supergence — Runtime Console Banner
 */
(() => {
  if (typeof window === 'undefined' || window.__supergence_shield_active__) return;
  window.__supergence_shield_active__ = true;

  try {
    const isLocalDev = window.location.search.includes('dev=1');
    if (!isLocalDev && typeof console !== 'undefined') {
      const bannerStyle =
        'color: #0ea5e9; font-size: 16px; font-weight: bold; font-family: system-ui;';
      const warningStyle =
        'color: #f59e0b; font-size: 13px; font-weight: normal; font-family: system-ui;';
      console.log('%cSupergence // SIS 1.0', bannerStyle);
      console.log('%cLocal-first AI workspace.', warningStyle);
    }
  } catch (_) {}
})();
