/* ==========================================================================
   LIQUID GLASS SLIDER (bilalgursen/liquid-glass style)
   Enhances #sgChatSizeSlider with a translucent glass lens thumb that
   morphs, refracts the track, and stretches with drag velocity.
   ========================================================================== */
(function initLiquidGlassSlider() {
  const attached = new WeakSet();

  function isReducedMotion() {
    return document.body.dataset.sgMotion === 'off' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  function attach(input) {
    if (!input || attached.has(input)) return;
    const parent = input.parentElement;
    if (!parent) return;
    attached.add(input);

    const wrap = document.createElement('div');
    wrap.className = 'sg-lg-slider-wrap';
    parent.insertBefore(wrap, input);
    wrap.appendChild(input);

    const thumb = document.createElement('div');
    thumb.className = 'sg-lg-slider-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    wrap.appendChild(thumb);

    let lastX = null;
    let stretchRaf = 0;
    let stretch = 0;

    const syncPosition = () => {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const val = Number(input.value || 0);
      const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
      wrap.style.setProperty('--sg-slider-pct', `${pct}%`);
      input.style.setProperty('--sg-range-fill', `${pct}%`);
    };

    const decayStretch = () => {
      stretch = isReducedMotion() ? 0 : stretch * 0.78;
      if (Math.abs(stretch) < 0.004) {
        stretch = 0;
        thumb.style.removeProperty('--sg-thumb-sx');
        thumb.style.removeProperty('--sg-thumb-sy');
        stretchRaf = 0;
        return;
      }
      thumb.style.setProperty('--sg-thumb-sx', (1 + stretch).toFixed(3));
      thumb.style.setProperty('--sg-thumb-sy', (1 - stretch * 0.45).toFixed(3));
      stretchRaf = requestAnimationFrame(decayStretch);
    };

    const onPointerMove = (e) => {
      if (!wrap.classList.contains('is-dragging') || isReducedMotion()) return;
      if (lastX !== null) {
        const dx = Math.abs(e.clientX - lastX);
        stretch = Math.min(0.18, Math.max(stretch, dx * 0.012));
        if (!stretchRaf) stretchRaf = requestAnimationFrame(decayStretch);
      }
      lastX = e.clientX;
    };

    input.addEventListener('pointerdown', (e) => {
      wrap.classList.add('is-dragging');
      lastX = e.clientX;
      syncPosition();
    });

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const endDrag = () => {
      if (!wrap.classList.contains('is-dragging')) return;
      wrap.classList.remove('is-dragging');
      lastX = null;
    };
    window.addEventListener('pointerup', endDrag, { passive: true });
    window.addEventListener('pointercancel', endDrag, { passive: true });

    input.addEventListener('input', syncPosition);
    input.addEventListener('change', syncPosition);

    const observer = new MutationObserver(syncPosition);
    observer.observe(input, { attributes: true, attributeFilter: ['style', 'value'] });

    syncPosition();
  }

  function scan() {
    const slider = document.getElementById('sgChatSizeSlider');
    if (slider) attach(slider);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scan, { once: true });
  } else {
    scan();
  }

  const mo = new MutationObserver(scan);
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true });
  }
})();
