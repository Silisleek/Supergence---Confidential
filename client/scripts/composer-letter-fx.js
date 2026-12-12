/* ==========================================================================
   COMPOSER PER-LETTER ENTRANCE FX
   Animates each newly entered character in #sgCardInput once and settles.
   ========================================================================== */
(function initComposerLetterFx() {
  const attached = new WeakSet();
  const MAX_ANIMATED_INSERT = 24;

  function isReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  function findInsertedRange(prev, next) {
    let start = 0;
    const minLen = Math.min(prev.length, next.length);
    while (start < minLen && prev[start] === next[start]) start++;

    let prevEnd = prev.length;
    let nextEnd = next.length;
    while (prevEnd > start && nextEnd > start && prev[prevEnd - 1] === next[nextEnd - 1]) {
      prevEnd--;
      nextEnd--;
    }
    return { start, end: nextEnd };
  }

  function attach(input) {
    if (!input || attached.has(input)) return;
    const capsule = input.closest('.sg-card-composer-capsule');
    if (!capsule) return;

    attached.add(input);
    const mirror = document.createElement('div');
    mirror.className = 'sg-input-fx-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    capsule.insertBefore(mirror, input);

    let prevValue = input.value || '';

    const syncScroll = () => {
      mirror.scrollTop = input.scrollTop;
      mirror.style.height = input.style.height || '';
    };

    const render = (animate) => {
      const next = input.value || '';
      if (!next || isReducedMotion()) {
        input.classList.remove('sg-fx-active');
        mirror.textContent = '';
        prevValue = next;
        return;
      }

      input.classList.add('sg-fx-active');
      const { start, end } = animate
        ? findInsertedRange(prevValue, next)
        : { start: 0, end: 0 };
      prevValue = next;

      mirror.textContent = '';
      const insertedLen = end - start;
      const shouldAnimate = animate && insertedLen > 0 && insertedLen <= MAX_ANIMATED_INSERT;

      if (!shouldAnimate) {
        mirror.textContent = next;
        syncScroll();
        return;
      }

      if (start > 0) {
        mirror.appendChild(document.createTextNode(next.slice(0, start)));
      }
      for (let i = start; i < end; i++) {
        const ch = next[i];
        if (ch === '\n') {
          mirror.appendChild(document.createTextNode('\n'));
          continue;
        }
        const span = document.createElement('span');
        span.className = 'sg-typed-char';
        span.textContent = ch;
        if (insertedLen > 1) {
          span.style.animationDelay = `${(i - start) * 14}ms`;
        }
        mirror.appendChild(span);
      }
      if (end < next.length) {
        mirror.appendChild(document.createTextNode(next.slice(end)));
      }
      syncScroll();
    };

    input.addEventListener('input', () => render(true));
    input.addEventListener('scroll', syncScroll, { passive: true });
    input.addEventListener('change', () => render(false));

    // Poll-free sync when value is cleared programmatically on submit
    const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    if (desc && desc.set && desc.get) {
      Object.defineProperty(input, 'value', {
        configurable: true,
        get() {
          return desc.get.call(this);
        },
        set(val) {
          desc.set.call(this, val);
          if (!String(val || '')) render(false);
        },
      });
    }

    render(false);
  }

  function scan() {
    const input = document.getElementById('sgCardInput');
    if (input) attach(input);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scan, { once: true });
  } else {
    scan();
  }

  const observer = new MutationObserver(scan);
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();
