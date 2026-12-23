/* ==========================================================================
   SUPERGENCE LIQUID-GLASS VANILLA MOUNT (bilalgursen/liquid-glass WebGL2)
   Matches GlassLayer (glass-layer.tsx) springs, hover swell, press, pull,
   and optical refraction with borderless zero-layering CSS host handoff.
   ========================================================================== */
import { drawDom } from './dom-snapshot.js';
import {
  DESIGN_HEIGHT,
  SPRINGS,
  MENU,
  TEMPO_CSS,
  clamp,
  cohesionSoftness,
  getGlassEngine,
  lerp,
  setGlassTempo,
  smooth,
  stepSpring,
  surfaceColorOf,
} from './engine.js';
import { SWEEP_CSS, sweepFrom, sweepPage } from './glass-sweep.js';

const PRESS_SCALE = 1.08;
const HOVER_SCALE = 1.04;
const HOVER_GROW = 0.08;
const MAX_GROW_PX = 6;

const FIELD_SELECTOR = '.sg-card-composer-capsule';
const LENS_SELECTOR = '.sg-segmented-indicator';
const GROUP_SELECTOR = '#sgFloatingQuickActions';
const MESSAGE_SELECTOR = '#sgCardMessages .user-query-pill, #sgCardMessages .response-synthesis-card';
const TINTED_SELECTOR = '#sgCardSubmitBtn, #workspaceSendBtn, .sg-composer-circle-send';
const MENU_SELECTOR = [
  '#sgTeamRecipientPopup',
  '.sg-composer-model-popup',
  '#sgAgentPins',
  '#sgQuickModelPicker',
  '.sg-composer-context-dialog',
].join(', ');
const POPUP_SELECTOR = [
  MENU_SELECTOR,
  '.sg-glass-popover',
].join(', ');
const BUTTON_SELECTOR = [
  '#sgQuickNewChat',
  '#sgManageAgentPins',
  '.sg-fab-pill',
  '.shell-icon-button',
].join(', ');
const TARGET_SELECTOR = [
  '[data-glass-host]',
  FIELD_SELECTOR,
  LENS_SELECTOR,
  GROUP_SELECTOR,
  MESSAGE_SELECTOR,
  TINTED_SELECTOR,
  POPUP_SELECTOR,
  BUTTON_SELECTOR,
].join(', ');

const BROWN = [92 / 255, 58 / 255, 36 / 255];
const SELECTED = [106 / 255, 75 / 255, 60 / 255];
const CARD_INK = [40 / 255, 40 / 255, 40 / 255];

function kindOf(host) {
  if (host.matches(TINTED_SELECTOR)) return 'tinted';
  if (host.matches(MESSAGE_SELECTOR)) return 'message';
  if (host.matches(FIELD_SELECTOR)) return 'field';
  if (host.matches(LENS_SELECTOR)) return 'lens';
  if (host.matches(GROUP_SELECTOR)) return 'group';
  if (host.matches(POPUP_SELECTOR)) return 'popup';
  return 'button';
}

const mountedHosts = new Map();
const reducedMotion = () =>
  document.body.dataset.sgMotion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectTempoCss() {
  if (document.getElementById('sgLiquidGlassTempoCss')) return;
  const style = document.createElement('style');
  style.id = 'sgLiquidGlassTempoCss';
  style.textContent = `
    ${TEMPO_CSS}
    ${SWEEP_CSS}
    [data-glass-host] {
      isolation: isolate;
      -webkit-tap-highlight-color: transparent;
      border: none !important;
    }
    [data-glass-host][data-glass-ready] {
      background: transparent !important;
      border-color: transparent !important;
      box-shadow: none !important;
      -webkit-backdrop-filter: none !important;
      backdrop-filter: none !important;
    }
    .sg-liquid-glass-canvas {
      position: absolute;
      pointer-events: none;
      z-index: -1;
    }
    [data-glass-host]:not([data-glass-kind="field"]) > :not(.sg-liquid-glass-canvas) {
      position: relative;
      z-index: 1;
    }
  `;
  document.head.appendChild(style);
}

function parseCornerRadius(host, w, h) {
  const computed = getComputedStyle(host);
  const pxOf = (rounding) =>
    rounding.endsWith('%')
      ? (Math.min(w, h) * parseFloat(rounding)) / 100
      : parseFloat(rounding) || 0;
  const px = pxOf(computed.borderTopLeftRadius || '16px');
  return px >= Math.min(w, h) / 2 - 0.5 ? 999 : px;
}

function mountGlassHost(host, engine) {
  if (!host || mountedHosts.has(host)) return;
  if (host.closest('#sisOnboardingModal, .sg-setup-page')) return;
  const kind = kindOf(host);
  const animatedComposer = kind === 'field' && !!host.closest('#sgActiveConversationCard');
  const nested = host.parentElement?.closest('[data-glass-host]');
  if (nested && kind !== 'tinted' && kind !== 'popup') return;

  const computedPos = getComputedStyle(host).position;
  if (computedPos === 'static') {
    host.style.position = 'relative';
  }
  host.setAttribute('data-glass-host', '');

  const canvas = document.createElement('canvas');
  canvas.className = 'sg-liquid-glass-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  const swell = kind === 'button' || kind === 'tinted' || kind === 'group';
  host.dataset.glassKind = kind;
  let ready = false;
  let hovered = false;
  let pressed = false;
  let lastPaintAt = 0;
  let tintRgba = null;
  let surfaceRgba = null;
  let cachedW = 0;
  let cachedH = 0;
  let cachedCorner = 16;
  let visible = true;

  const press = { x: 0, v: 0 };
  const growX = { x: 0, v: 0 };
  const growY = { x: 0, v: 0 };
  const scale = { x: 1, v: 0 };
  const menu = { x: kind === 'popup' ? 0 : 1, v: 0 };
  let menuP = kind === 'popup' ? 0 : 1;
  let menuFromTop = true;
  let menuDriving = false;
  let closeStamp = 0;
  let lensObserver = null;

  const view = {
    canvas,
    ctx,
    dirty: true,
    visible: true,
    button: swell,
    pull: swell,
    grow: 1,
    step(dt, still) {
      if (!swell || still || reducedMotion()) {
        press.x = growX.x = growY.x = press.v = growX.v = growY.v = 0;
        scale.x = 1;
        scale.v = 0;
        view.grow = 1;
        return false;
      }

      const maxScale = 1 + (2 * MAX_GROW_PX) / Math.max(cachedW || 40, 1);
      const hov = hovered ? 1 : 0;
      const down = pressed || view.held === true;
      const target = down
        ? Math.min(PRESS_SCALE, maxScale)
        : hov
          ? Math.min(HOVER_SCALE, maxScale)
          : 1;

      const a = stepSpring(press, down ? 1 : 0, SPRINGS.press, dt);
      const b = stepSpring(growX, hov, SPRINGS.hoverX, dt);
      const c = stepSpring(growY, hov, SPRINGS.hoverY, dt);
      const d = stepSpring(scale, target, SPRINGS.press, dt);

      view.grow = scale.x;
      return a || b || c || d || pressed || hovered;
    },
    lens(refresh) {
      const rect = host.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || !visible) return null;

      const w = rect.width;
      const h = rect.height;

      if (refresh || !tintRgba || cachedW !== w || cachedH !== h) {
        cachedW = w;
        cachedH = h;
        cachedCorner = parseCornerRadius(host, w, h);
        const hex = kind === 'tinted' ? '#5c3a24' : '#282828';
        tintRgba = engine.resolveColor(hex);
        const surfCss = surfaceColorOf(host.parentElement) || '#000000';
        surfaceRgba = engine.resolveColor(surfCss);
      }

      const maxScale = 1 + (2 * MAX_GROW_PX) / Math.max(w, 1);
      const p = clamp(press.x, -0.12, 1.15);
      const s = Math.max(0.5, scale.x);
      const k = lerp(1, Math.min(PRESS_SCALE, maxScale), p) / s;
      const grow = (h * HOVER_GROW) / s;

      const hy = (h / 2) * k + grow * growY.x;
      const hx = (w / 2) * k + grow * growX.x;

      const melt = swell ? Math.ceil(cohesionSoftness(h) / 4) + 3 : 0;
      const softly = (swell ? 34 : 34 * 0.6) * 1.5;
      const below = ((swell ? 22 : 22 * 0.5) * 1.6 + softly) / DESIGN_HEIGHT;
      const padX = Math.max(8, Math.ceil(hx - w / 2 + 2), melt);
      const padTop = Math.max(10, Math.ceil(hy - h / 2 + 2), melt);
      const padBottom = Math.max(
        padTop,
        Math.round(Math.min(h, 64) * Math.max(0.8, below + 0.08) + 4),
      );

      const pc = clamp(press.x);
      const effectiveH = Math.max(h, 24);
      const unit = effectiveH / DESIGN_HEIGHT;
      const bevel = lerp(DESIGN_HEIGHT * 0.42, 62, pc);
      const baseCorner = cachedCorner;
      let radius = baseCorner === 999 ? 999 : baseCorner * (hy / (h / 2));
      let shapeHx = hx;
      let shapeHy = hy;
      let shapeCx = padX + w / 2;
      let shapeCy = padTop + h / 2;

      if (kind === 'popup' && menuP < 0.995) {
        const p = menuP;
        const leadT = p <= 0 ? 0 : p >= 1 ? p : 1 - (1 - p) ** MENU.lead;
        const followT = p <= 0 ? 0 : p >= 1 ? p : p ** MENU.follow;
        const glassW = w * Math.max(0.04, Math.min(leadT, 1.2));
        const glassH = h * Math.max(0.04, Math.min(followT, 1.2));
        const left = (w - glassW) / 2;
        const top = menuFromTop ? 0 : h - glassH;
        shapeHx = glassW / 2;
        shapeHy = glassH / 2;
        shapeCx = padX + left + shapeHx;
        shapeCy = padTop + top + shapeHy;
        const short = Math.max(1, Math.min(glassW, glassH));
        const roundMix = smooth(MENU.roundFrom, MENU.roundUntil, clamp(p));
        const roundFloor = MENU.round * short;
        radius = baseCorner === 999
          ? 999
          : lerp(Math.max(baseCorner, roundFloor), baseCorner, roundMix);
      }

      const card = kind === 'field' || kind === 'popup' || kind === 'message';
      const isMsg = kind === 'message';
      const rgb = kind === 'lens' ? SELECTED : kind === 'tinted'
        ? BROWN
        : card
          ? CARD_INK
          : tintRgba
            ? [tintRgba[0], tintRgba[1], tintRgba[2]]
            : [0.02, 0.02, 0.03];
      const surfaceRgb = surfaceRgba
        ? [surfaceRgba[0], surfaceRgba[1], surfaceRgba[2]]
        : [0, 0, 0];

      return {
        left: -padX - host.clientLeft,
        top: -padTop - host.clientTop,
        width: w + padX * 2,
        height: h + padTop + padBottom,
        unit,
        cx: shapeCx,
        cy: shapeCy,
        hx: shapeHx,
        hy: shapeHy,
        radius,
        bodyX: 0,
        bevel,
        shadow: card ? 0 : 0.55,
        shadowSoftness: 1,
        shadowOffset: 1,
        shadowFlush: false,
        strength: kind === 'lens' ? 0.94 : kind === 'tinted' ? 0.9 : isMsg ? 0.62 : card ? 0.4 : 1.05,
        color: rgb,
        surface: surfaceRgb,
        edgeClear: kind === 'tinted' ? 0.18 : 0.2,
        border: isMsg ? [1, 1, 1] : undefined,
        borderAlpha: isMsg ? 0.18 : 0,
        borderWidth: isMsg ? 0.9 : 0,
        outline: undefined,
        pointerLight: !isMsg,
        tune: {
          bendCurve: card ? 12 : 1.6,
          bendDepth: card ? 0.7 : 1,
          saturation: card ? 1.5 : 1.4,
          rim: animatedComposer ? 0 : isMsg ? 0.45 : card ? 0.7 : 0.85,
          frostEdge: 1,
        },
        refraction: kind === 'tinted'
          ? undefined
          : {
              refract: card ? 8 : kind === 'lens' ? 20 : 30,
              magnify: 0,
              dispersion: card ? 0 : kind === 'lens' ? 0.1 : 0.14,
              blurCenter: card ? 0 : 0.35,
              blurEdge: card ? 0 : 2.2,
              frost: isMsg ? 0.62 : kind === 'field' ? 0.22 : kind === 'popup' ? 0.74 : kind === 'group' ? 0.28 : kind === 'lens' ? 0.2 : 0.08,
              blurMix: 1,
              blur: isMsg ? 3 : kind === 'field' ? 10 : kind === 'popup' ? 6 : kind === 'group' ? 2 : kind === 'lens' ? 1.5 : 0.8,
              radial: card ? 0.065 : undefined,
              paint(back) {
                const now = performance.now();
                if (!refresh && !hovered && !pressed && now - lastPaintAt < 120) return false;
                lastPaintAt = now;
                const root = document.body;
                if (!root) return false;
                back.translate(padX, padTop);
                try {
                  drawDom(back, root, {
                    origin: { left: rect.left, top: rect.top },
                    region: {
                      left: rect.left - padX,
                      top: rect.top - padTop,
                      right: rect.right + padX,
                      bottom: rect.bottom + padBottom,
                    },
                    skip: (el) =>
                      el === host ||
                      (kind === 'lens' && el.parentElement === host.parentElement) ||
                      el === canvas ||
                      el.hasAttribute('data-glass-skip') ||
                      host.contains(el),
                  });
                } catch {
                  return false;
                }
                return true;
              },
            },
        screenX: rect.left + w / 2,
        screenY: rect.top + h / 2,
        scale: 1,
      };
    },
    drawn() {
      if (ready) return;
      ready = true;
      host.dataset.glassReady = '';
      host.dataset.glassTone = kind === 'tinted' || kind === 'lens' ? 'brand' : 'dark';
    },
    lost() {
      ready = false;
      delete host.dataset.glassReady;
      delete host.dataset.glassTone;
    },
  };

  const markDirty = () => {
    view.dirty = true;
    engine.wake();
  };

  const onEnter = () => {
    if (!swell) return;
    hovered = true;
    engine.wake();
  };
  const onLeave = () => {
    if (!swell) return;
    hovered = false;
    pressed = false;
    engine.wake();
  };
  const onDown = (e) => {
    if (!swell || e.button !== 0) return;
    pressed = true;
    engine.wake();
  };
  const onUp = () => {
    if (!swell) return;
    pressed = false;
    engine.wake();
  };

  if (swell) {
    host.addEventListener('pointerenter', onEnter, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });
    host.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
  }

  const paintMenuContent = (shown, clear) => {
    for (const child of host.children) {
      if (child === canvas) continue;
      if (clear) {
        child.style.opacity = '';
        child.style.filter = '';
      } else {
        child.style.opacity = String(shown);
        const blur = (1 - shown) * MENU.contentBlur;
        child.style.filter = blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : '';
      }
    }
  };

  const ensureMenuDrive = () => {
    if (menuDriving || kind !== 'popup') return;
    menuDriving = true;
    engine.drive((dt) => {
      const open = popupIsOpen(host);
      if (reducedMotion()) {
        menu.x = open ? 1 : 0;
        menu.v = 0;
        menuP = menu.x;
        paintMenuContent(1, true);
        view.dirty = true;
        menuDriving = false;
        return false;
      }
      if (!open && !closeStamp) closeStamp = performance.now();
      if (open) closeStamp = 0;
      const moving = stepSpring(menu, open ? 1 : 0, {
        omega: (Math.PI * 2) / (open ? MENU.open : MENU.close),
        zeta: Math.max(0.2, 1 - (open ? MENU.openBounce : MENU.closeBounce)),
      }, dt);
      menuP = menu.x;
      host.dataset.glassMenu = menu.x.toFixed(3);
      const shown = open
        ? smooth(MENU.contentFrom, MENU.contentTo, clamp(menu.x))
        : 1 - clamp((performance.now() - closeStamp) / (MENU.closeFade * 1000));
      paintMenuContent(Math.max(0, shown), !moving);
      view.dirty = true;
      if (!moving) {
        menuDriving = false;
        return false;
      }
      return true;
    });
  };

  const beginMenu = () => {
    if (kind !== 'popup') return;
    menuFromTop = host.dataset.glassAnchor !== 'bottom';
    if (popupIsOpen(host)) {
      if (!menuDriving || menu.x > 0.85) {
        menu.x = 0;
        menu.v = 0;
        menuP = 0;
      }
      closeStamp = 0;
    } else if (!closeStamp) {
      closeStamp = performance.now();
    }
    ensureMenuDrive();
  };

  if (kind === 'lens') {
    const slideX = { x: 0, v: 0 };
    const slideW = { x: 0, v: 0 };
    let lensTargetX = 0;
    let lensTargetW = 0;
    let lensDriving = false;
    let lensWriting = false;
    let lensEcho = '';
    let lensSeen = false;

    const readLensTarget = () => {
      const match = /translate3d\(\s*([-\d.]+)px/.exec(host.style.transform || '');
      lensTargetX = match ? Number(match[1]) : slideX.x;
      const width = Number.parseFloat(host.style.width);
      lensTargetW = Number.isFinite(width) ? width : host.offsetWidth;
    };

    const ensureLensDrive = () => {
      if (lensDriving) return;
      lensDriving = true;
      engine.drive((dt) => {
        if (reducedMotion()) {
          slideX.x = lensTargetX;
          slideW.x = lensTargetW;
          slideX.v = slideW.v = 0;
          lensDriving = false;
          return false;
        }
        const movingX = stepSpring(slideX, lensTargetX, SPRINGS.slide, dt);
        const movingW = stepSpring(slideW, lensTargetW, SPRINGS.slide, dt);
        lensWriting = true;
        host.style.transform = `translate3d(${slideX.x}px, 0, 0)`;
        host.style.width = `${slideW.x}px`;
        lensEcho = `${host.style.transform}|${host.style.width}`;
        lensWriting = false;
        view.dirty = true;
        if (!movingX && !movingW) {
          lensDriving = false;
          return false;
        }
        return true;
      });
    };

    readLensTarget();
    slideX.x = lensTargetX;
    slideW.x = lensTargetW;
    lensSeen = true;

    const lensObserverLocal = new MutationObserver(() => {
      if (lensWriting) return;
      if (lensEcho && lensEcho === `${host.style.transform}|${host.style.width}`) return;
      const prevX = lensTargetX;
      const prevW = lensTargetW;
      readLensTarget();
      if (!lensSeen) {
        slideX.x = lensTargetX;
        slideW.x = lensTargetW;
        lensSeen = true;
        return;
      }
      if (Math.abs(lensTargetX - prevX) < 0.5 && Math.abs(lensTargetW - prevW) < 0.5) return;
      ensureLensDrive();
    });
    lensObserver = lensObserverLocal;
    lensObserver.observe(host, { attributes: true, attributeFilter: ['style'] });
  }

  const ro = new ResizeObserver(markDirty);
  ro.observe(host);

  const io = new IntersectionObserver((entries) => {
    const entry = entries[0];
    visible = Boolean(entry?.isIntersecting);
    view.visible = visible;
    if (visible) markDirty();
  });
  io.observe(host);

  if (kind === 'popup' && popupIsOpen(host)) beginMenu();

  engine.add(view);
  mountedHosts.set(host, {
    view,
    beginMenu,
    destroy() {
      if (swell) {
        host.removeEventListener('pointerenter', onEnter);
        host.removeEventListener('pointerleave', onLeave);
        host.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      }
      lensObserver?.disconnect();
      ro.disconnect();
      io.disconnect();
      engine.remove(view);
      canvas.remove();
      host.removeAttribute('data-glass-host');
      delete host.dataset.glassReady;
      delete host.dataset.glassKind;
      delete host.dataset.glassTone;
    },
  });
}

const openPopupStates = new WeakMap();

function popupIsOpen(popup) {
  if (!(popup instanceof Element)) return false;
  if (popup.hasAttribute('popover')) return popup.matches(':popover-open');
  if (popup.tagName === 'DIALOG') return popup.open;
  const details = popup.closest('details');
  if (details) return details.open;
  const style = getComputedStyle(popup);
  return !popup.hasAttribute('hidden')
    && style.display !== 'none'
    && style.visibility !== 'hidden'
    && popup.getBoundingClientRect().height > 2;
}

function animateSelectPopupOpen(popup) {
  if (!popup || reducedMotion()) return;
  const trigger =
    popup.id === 'sgTeamRecipientPopup'
      ? document.getElementById('sgTeamRecipientPill')
      : popup.id === 'sgAgentPins'
        ? document.getElementById('sgManageAgentPins')
        : popup.previousElementSibling;

  if (trigger) {
    const pRect = popup.getBoundingClientRect();
    const tRect = trigger.getBoundingClientRect();
    const ox = clamp((tRect.left + tRect.width / 2 - pRect.left) / Math.max(pRect.width, 1), 0.1, 0.9);
    const oy = tRect.top > pRect.bottom ? 1 : 0;
    popup.style.transformOrigin = `${(ox * 100).toFixed(1)}% ${oy * 100}%`;
  } else {
    popup.style.transformOrigin = '50% 0%';
  }
  popup.dataset.glassAnchor = popup.style.transformOrigin.endsWith('100%') ? 'bottom' : 'top';
  mountedHosts.get(popup)?.beginMenu?.();
}

function syncSelectPopups(engine) {
  document.querySelectorAll(MENU_SELECTOR).forEach((popup) => {
    const style = getComputedStyle(popup);
    const isOpen =
      !popup.hasAttribute('hidden') &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      (popup.matches(':popover-open') || !popup.hasAttribute('popover'));
    const wasOpen = openPopupStates.get(popup) || false;
    if (isOpen && !wasOpen) {
      openPopupStates.set(popup, true);
      const entry = mountedHosts.get(popup);
      if (entry) {
        entry.view.dirty = true;
        engine.wake();
      }
      animateSelectPopupOpen(popup);
    } else if (!isOpen && wasOpen) {
      openPopupStates.set(popup, false);
      mountedHosts.get(popup)?.beginMenu?.();
    }
  });
}

const opaque = window.matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');

function refresh() {
  if (opaque.matches) {
    for (const entry of mountedHosts.values()) entry.destroy();
    mountedHosts.clear();
    return;
  }
  const engine = getGlassEngine();
  if (!engine) return;
  injectTempoCss();
  setGlassTempo('quick');
  document.documentElement.dataset.glassTempo = 'quick';
  document.querySelectorAll(TARGET_SELECTOR).forEach((el) => {
    try {
      mountGlassHost(el, engine);
      const entry = mountedHosts.get(el);
      const glassKind = el.dataset.glassKind;
      if (entry && (glassKind === 'field' || glassKind === 'lens' || glassKind === 'popup')) {
        entry.view.dirty = true;
      }
    } catch (error) {
      window.__sgGlassMountError = {
        id: el.id,
        className: el.className?.toString?.().slice(0, 80),
        message: error?.message,
      };
    }
  });
  for (const host of [...mountedHosts.keys()]) {
    const readingSurface = host.matches('dialog.shell-dialog') && !host.matches('.sg-composer-context-dialog');
    if (!host.isConnected || readingSurface) {
      mountedHosts.get(host)?.destroy();
      mountedHosts.delete(host);
    }
  }
  engine.wake();
  syncSelectPopups(engine);
}

function init() {
  opaque.addEventListener('change', refresh);
  const engine = getGlassEngine();
  if (!engine) return;

  refresh();

  document.addEventListener('toggle', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const host = target.matches('[data-glass-host]')
      ? target
      : target.querySelector('[data-glass-host]');
    const entry = host && mountedHosts.get(host);
    if (entry) {
      entry.view.dirty = true;
      entry.beginMenu?.();
    }
    engine.wake();
  }, true);

  // Batch DOM updates from streaming replies and skip unrelated class changes.
  let pending = false;
  const observer = new MutationObserver((records) => {
    if (pending || opaque.matches) return;
    const changed = records.some(({ type, target, addedNodes, removedNodes }) => {
      if (type === 'attributes') return target.matches(TARGET_SELECTOR) || target.matches('details');
      if (target.closest?.(MENU_SELECTOR)) return true;
      return [...addedNodes, ...removedNodes].some(node =>
        node.nodeType === Node.ELEMENT_NODE &&
        (node.matches(TARGET_SELECTOR) || node.querySelector(TARGET_SELECTOR))
      );
    });
    if (!changed) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      refresh();
    });
  });
  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', 'class', 'open'],
    });
  }
}

window.SupergenceLiquidGlassMount = {
  refresh,
  mountGlassHost,
  triggerSweep,
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

function triggerSweep(originEl) {
  if (reducedMotion()) return;
  const el =
    originEl && originEl.isConnected
      ? originEl
      : document.getElementById('sgCardSubmitBtn') || document.getElementById('workspaceSendBtn');
  if (!el) return;
  try {
    void sweepPage({
      ...sweepFrom(el),
      change() {},
    });
  } catch {
    // Graceful no-op if View Transitions or WebGL2 are unavailable.
  }
}

window.SupergenceLiquidGlassMount = {
  refresh,
  mountGlassHost,
  triggerSweep,
};
