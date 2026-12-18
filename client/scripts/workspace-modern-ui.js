/* ==========================================================================
   SUPERGENCE MODERN WORKSPACE UI CONTROLLER
   Flagship X + YouTube + iOS Liquid-Glass Enhancement Layer
   - Floating bottom-right quick-action pills (scroll-to-latest, new chat,
     workspace pane toggle, command search)
   - Segmented pill sliding indicator for .sg-island-mode-switch & .sw-nav
   - Interactive iOS/YouTube smooth slider tooltips & pointer-drag physics
   - Frosted glass popover spring micro-animations (Web Animations API)
   - Zero-dependency, respects prefers-reduced-motion & SupergenceMotion
   ========================================================================== */
(() => {
  if (typeof window === 'undefined' || window.SupergenceModernUI) return;

  const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const EASE_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function canAnimate() {
    if (reducedMotionQuery.matches) return false;
    if (window.SupergenceMotion?.motionEnabled) {
      return Boolean(window.SupergenceMotion.motionEnabled());
    }
    return document.body?.dataset.sgMotion !== 'off';
  }

  function injectModernStyles() {
    if (document.getElementById('sgModernUiStyles')) return;
    const style = document.createElement('style');
    style.id = 'sgModernUiStyles';
    style.textContent = `
      /* Segmented Pill Sliding Indicator */
      .sg-island-mode-switch {
        position: relative;
        isolation: isolate;
      }
      .sg-segmented-indicator {
        position: absolute;
        top: 3px;
        left: 0;
        height: calc(100% - 6px);
        border-radius: 9999px;
        background: var(--sg-hover-pill, rgba(255, 255, 255, 0.12));
        border: none;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);
        pointer-events: none;
        z-index: 0;
        transition:
          transform 280ms ${EASE_OUT},
          width 280ms ${EASE_OUT},
          opacity 180ms ease;
        will-change: transform, width;
      }
      .sg-island-mode-switch > button {
        position: relative;
        z-index: 1;
      }

      /* Floating Bottom-Right Quick-Action Pills (Borderless Frosted Glass) */
      .sg-floating-quick-actions {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 95;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px;
        border-radius: 9999px;
        background: var(--sg-glass-popover, rgba(22, 22, 24, 0.84));
        backdrop-filter: var(--sg-glass-blur, blur(24px) saturate(180%));
        -webkit-backdrop-filter: var(--sg-glass-blur, blur(24px) saturate(180%));
        border: none;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.56);
      }
      .sg-quick-pill-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 34px;
        padding: 0 12px;
        border-radius: 9999px;
        border: none;
        background: transparent;
        color: var(--sg-text, #f4f4f5);
        font-size: 12.5px;
        font-weight: 500;
        letter-spacing: -0.01em;
        cursor: pointer;
        transition:
          background-color 160ms ${EASE_OUT},
          transform 140ms ${EASE_SPRING},
          opacity 160ms ease;
      }
      .sg-quick-pill-btn.is-icon-only {
        width: 34px;
        padding: 0;
      }
      .sg-quick-pill-btn svg {
        width: 15px;
        height: 15px;
        stroke: currentColor;
        fill: none;
        stroke-width: 1.75;
        stroke-linecap: round;
        stroke-linejoin: round;
        flex-shrink: 0;
        transition: transform 180ms ${EASE_SPRING};
      }
      .sg-quick-pill-btn kbd {
        font-family: var(--sg-font-mono, ui-monospace, monospace);
        font-size: 10.5px;
        padding: 1px 6px;
        border-radius: 9999px;
        background: rgba(255, 255, 255, 0.08);
        border: none;
        color: var(--sg-text-dim, #94a3b8);
      }
      .sg-quick-pill-btn.is-primary {
        background: var(--sg-pill-primary-bg, #eff3f4);
        color: var(--sg-pill-primary-ink, #0f1419);
        font-weight: 600;
      }
      @media (hover: hover) and (pointer: fine) {
        .sg-quick-pill-btn:hover {
          background: var(--sg-hover-pill, rgba(255, 255, 255, 0.09));
        }
        .sg-quick-pill-btn:hover svg {
          transform: scale(1.08);
        }
        .sg-quick-pill-btn.is-primary:hover {
          background: var(--sg-pill-primary-hover, #d7dbdc);
        }
      }
      .sg-quick-pill-btn:active {
        transform: scale(var(--sg-press-scale, 0.97));
      }
      .sg-quick-pill-btn[hidden] {
        display: none !important;
      }

      /* iOS / YouTube Smooth Slider Tooltip & Physics (Borderless) */
      .sg-ios-slider-wrap {
        position: relative;
        display: flex;
        align-items: center;
        width: 100%;
      }
      .sg-ios-slider-tooltip {
        position: absolute;
        bottom: calc(100% + 10px);
        left: var(--sg-slider-pct, 50%);
        transform: translateX(-50%) translateY(4px) scale(0.92);
        padding: 3px 9px;
        border-radius: 9999px;
        background: var(--sg-glass-popover, rgba(22, 22, 24, 0.9));
        backdrop-filter: blur(20px) saturate(185%);
        -webkit-backdrop-filter: blur(20px) saturate(185%);
        border: none;
        color: var(--sg-text, #f4f4f5);
        font-size: 11px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
        opacity: 0;
        white-space: nowrap;
        box-shadow: 0 8px 22px rgba(0, 0, 0, 0.48);
        transition:
          opacity 150ms ${EASE_OUT},
          transform 180ms ${EASE_SPRING};
        z-index: 20;
      }
      .sg-ios-slider-wrap:hover .sg-ios-slider-tooltip,
      .sg-ios-slider-wrap.is-dragging .sg-ios-slider-tooltip,
      .sg-ios-slider-wrap:focus-within .sg-ios-slider-tooltip {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
      }

      @media (max-width: 720px) {
        .sg-floating-quick-actions {
          right: 12px;
          bottom: 12px;
        }
        .sg-quick-pill-btn .sg-quick-pill-label,
        .sg-quick-pill-btn kbd {
          display: none;
        }
        .sg-quick-pill-btn {
          width: 34px;
          padding: 0;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .sg-segmented-indicator,
        .sg-quick-pill-btn,
        .sg-ios-slider-tooltip {
          transition: opacity 150ms ease !important;
          animation: none !important;
        }
        .sg-quick-pill-btn:active {
          transform: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  /* ── 1. Segmented Pill Sliding Indicator ──────────────────────────────── */
  const boundSegmentedContainers = new WeakSet();

  function attachSegmentedIndicator(container, itemSelector, activeCheck) {
    if (!container || boundSegmentedContainers.has(container)) return;
    boundSegmentedContainers.add(container);

    let indicator = container.querySelector(':scope > .sg-segmented-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'sg-segmented-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      container.prepend(indicator);
    }

    const sync = (immediate = false) => {
      const items = Array.from(container.querySelectorAll(itemSelector));
      const active = items.find(activeCheck);
      if (!active) {
        indicator.style.opacity = '0';
        return;
      }
      const cRect = container.getBoundingClientRect();
      const aRect = active.getBoundingClientRect();
      if (!cRect.width || !aRect.width) return;
      const offsetX = aRect.left - cRect.left + container.scrollLeft;
      if (immediate || !canAnimate()) indicator.style.transition = 'none';
      indicator.style.opacity = '1';
      indicator.style.width = `${aRect.width}px`;
      indicator.style.transform = `translate3d(${offsetX}px, 0, 0)`;
      if (immediate || !canAnimate()) {
        requestAnimationFrame(() => {
          indicator.style.transition = '';
        });
      }
    };

    const observer = new MutationObserver(() => sync(false));
    observer.observe(container, {
      attributes: true,
      subtree: true,
      attributeFilter: ['class', 'aria-selected', 'aria-pressed'],
    });
    const ro = new ResizeObserver(() => sync(true));
    ro.observe(container);
    requestAnimationFrame(() => sync(true));
  }

  function initSegmentedControls() {
    const modeSwitch = document.querySelector('.sg-island-mode-switch');
    if (modeSwitch) {
      modeSwitch.classList.add('sg-segmented');
      modeSwitch.querySelectorAll('button').forEach((btn) => {
        btn.classList.add('sg-segmented-tab', 'sg-pill-press');
        btn.classList.toggle(
          'is-active',
          btn.classList.contains('active') || btn.getAttribute('aria-pressed') === 'true',
        );
      });
      attachSegmentedIndicator(
        modeSwitch,
        'button',
        (el) => el.classList.contains('active') || el.getAttribute('aria-pressed') === 'true',
      );
    }
  }

  /* ── 2. Interactive iOS / YouTube Smooth Sliders ──────────────────────── */
  const boundSliders = new WeakSet();

  function enhanceSlider(slider) {
    if (!slider || boundSliders.has(slider)) return;
    boundSliders.add(slider);
    slider.classList.add('sg-ios-slider');

    let wrap = slider.parentElement;
    if (!wrap || !wrap.classList.contains('sg-ios-slider-wrap')) {
      wrap = document.createElement('div');
      wrap.className = 'sg-ios-slider-wrap';
      slider.parentNode?.insertBefore(wrap, slider);
      wrap.appendChild(slider);
    }

    let tooltip = wrap.querySelector('.sg-ios-slider-tooltip');
    if (!tooltip) {
      tooltip = document.createElement('span');
      tooltip.className = 'sg-ios-slider-tooltip';
      tooltip.setAttribute('aria-hidden', 'true');
      wrap.appendChild(tooltip);
    }

    const syncSlider = () => {
      const min = Number(slider.min || 0);
      const max = Number(slider.max || 100);
      const val = Number(slider.value || min);
      const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
      const pctText = `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`;
      slider.style.setProperty('--sg-range-fill', pctText);
      slider.style.setProperty('--sg-slider-fill', pctText);
      wrap.style.setProperty('--sg-slider-pct', pctText);
      tooltip.textContent = slider.id === 'sgChatSizeSlider' ? `${Math.round(val)}%` : `${val}`;
    };

    slider.addEventListener('input', syncSlider);
    slider.addEventListener('change', syncSlider);
    slider.addEventListener('pointerdown', () => {
      wrap.classList.add('is-dragging');
      syncSlider();
    });
    const endDrag = () => {
      if (!wrap.classList.contains('is-dragging')) return;
      wrap.classList.remove('is-dragging');
      if (canAnimate()) {
        tooltip.animate(
          [
            { transform: 'translateX(-50%) scale(1.1)' },
            { transform: 'translateX(-50%) scale(1)' },
          ],
          { duration: 240, easing: EASE_SPRING },
        );
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    syncSlider();
  }

  function initSliders() {
    document.querySelectorAll('input[type="range"]').forEach(enhanceSlider);
  }

  /* ── 3. Floating Bottom-Right Quick-Action Pills ──────────────────────── */
  function getActiveScrollArea() {
    return (
      document.getElementById('sgCardMessages') || document.getElementById('chatScrollContainer')
    );
  }

  function mountFloatingQuickActions() {
    const composer = document.querySelector('#sgActiveConversationCard .sg-card-composer-wrap');
    const existing = document.getElementById('sgFloatingQuickActions');
    if (existing) {
      if (composer && existing.parentElement !== composer) {
        existing.querySelectorAll('button:not(#sgQuickScrollBottom)').forEach(button => button.remove());
        composer.prepend(existing);
      }
      return;
    }
    const bar = document.createElement('aside');
    bar.id = 'sgFloatingQuickActions';
    bar.className = 'sg-floating-quick-actions sg-fab-stack';
    bar.setAttribute('aria-label', 'Quick workspace actions');

    bar.innerHTML = `
      <button type="button" class="sg-quick-pill-btn sg-fab-pill sg-fab-pill--icon sg-pill-press is-icon-only" id="sgQuickScrollBottom"
              title="Jump to latest message" aria-label="Jump to latest message" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6"/></svg>
      </button>
      <button type="button" class="sg-quick-pill-btn sg-fab-pill sg-pill-press" id="sgQuickCommand"
              title="Search conversations (Ctrl+K)" aria-label="Search conversations">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <span class="sg-quick-pill-label">Search</span>
        <kbd aria-hidden="true">K</kbd>
      </button>
      <button type="button" class="sg-quick-pill-btn sg-fab-pill sg-pill-press" id="sgQuickTogglePane"
              title="Toggle workspace panel" aria-label="Toggle workspace panel">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M15 5v14"/></svg>
        <span class="sg-quick-pill-label">Panel</span>
      </button>
      <button type="button" class="sg-quick-pill-btn sg-fab-pill sg-pill-btn--primary sg-pill-press is-primary" id="sgQuickNewChat"
              title="New conversation (Ctrl+Shift+O)" aria-label="New conversation">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        <span class="sg-quick-pill-label">New</span>
      </button>
    `;

    if (composer) {
      // Search, panel and new chat already live in the toolbar and conversation rail.
      bar.querySelectorAll('button:not(#sgQuickScrollBottom)').forEach(button => button.remove());
      composer.prepend(bar);
    } else document.body.appendChild(bar);

    if (canAnimate()) {
      bar.animate(
        [
          { opacity: 0, transform: 'scale(0.96)', filter: 'blur(3px)' },
          { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' },
        ],
        { duration: 240, easing: EASE_OUT },
      );
    }

    const scrollBtn = bar.querySelector('#sgQuickScrollBottom');
    scrollBtn?.addEventListener('click', () => {
      const area = getActiveScrollArea();
      if (!area) return;
      area.scrollTo({
        top: area.scrollHeight,
        behavior: canAnimate() ? 'smooth' : 'auto',
      });
    });

    bar.querySelector('#sgQuickCommand')?.addEventListener('click', () => {
      if (window.SupergenceLiquidGlass) {
        window.SupergenceLiquidGlass.toggleDrawer(true);
        window.SupergenceConversationSidebar?.focusSearch();
      } else {
        window.toggleConversationsSidebar?.();
      }
    });

    bar.querySelector('#sgQuickTogglePane')?.addEventListener('click', () => {
      const toggle = document.getElementById('sgWorkspacePaneToggle');
      if (toggle) {
        toggle.checked = !toggle.checked;
        toggle.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        window.toggleWorkspaceSideBrowser?.();
      }
    });

    bar.querySelector('#sgQuickNewChat')?.addEventListener('click', () => {
      window.startNewWorkspaceThread?.();
      (document.getElementById('sgCardInput') || document.getElementById('workspaceInp'))?.focus();
    });

    const syncScrollVisibility = () => {
      const area = getActiveScrollArea();
      if (!area || !scrollBtn) return;
      const distanceFromBottom = area.scrollHeight - area.scrollTop - area.clientHeight;
      scrollBtn.hidden = distanceFromBottom < 120;
    };

    document.addEventListener('scroll', syncScrollVisibility, { passive: true, capture: true });
    syncScrollVisibility();
  }

  /* ── 4. Frosted Glass Popover Spring Animations ───────────────────────── */
  const boundPopovers = new WeakSet();

  function animatePopoverOpen(el) {
    if (!el || !canAnimate()) return;
    el.animate(
      [
        { opacity: 0, transform: 'scale(0.96)', filter: 'blur(3px)' },
        { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' },
      ],
      { duration: 200, easing: EASE_OUT },
    );
  }

  function initPopoverAnimations() {
    const detailsMenu = document.querySelector('.sg-workspace-menu');
    if (detailsMenu && !boundPopovers.has(detailsMenu)) {
      boundPopovers.add(detailsMenu);
      const actionsEl = detailsMenu.querySelector('.sg-workspace-actions');
      actionsEl?.classList.add('sg-glass-popover');
      detailsMenu.addEventListener('toggle', () => {
        if (detailsMenu.open) {
          actionsEl?.classList.add('sg-popover-enter');
          animatePopoverOpen(actionsEl);
        }
      });
    }

    for (const id of ['sgQuickModelPicker', 'sgAgentPins']) {
      const pop = document.getElementById(id);
      if (pop && !boundPopovers.has(pop)) {
        boundPopovers.add(pop);
        pop.classList.add('sg-glass-popover');
        pop.addEventListener('toggle', (event) => {
          if (event.newState === 'open') {
            pop.classList.add('sg-popover-enter');
            animatePopoverOpen(pop);
          }
        });
      }
    }
  }

  function refresh() {
    injectModernStyles();
    initSegmentedControls();
    initSliders();
    mountFloatingQuickActions();
    initPopoverAnimations();
    window.SupergenceLiquidGlassMount?.refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', refresh, { once: true });
  } else {
    refresh();
  }

  window.SupergenceModernUI = {
    refresh,
    enhanceSlider,
    attachSegmentedIndicator,
  };
})();
