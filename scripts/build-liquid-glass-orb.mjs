import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const sourcePath = 'brand/liquid-glass-orb/liquid-glass-orb.tsx';
if (!fs.existsSync(sourcePath)) {
  console.error('Missing brand/liquid-glass-orb/liquid-glass-orb.tsx');
  process.exit(1);
}

const rawTsx = fs.readFileSync(sourcePath, 'utf8');
const { code: transpiled } = await esbuild.transform(rawTsx, { loader: 'tsx', format: 'esm' });

// Find the start of createFluidAgentOrbEntrance
const coreEnd = transpiled.indexOf('function createFluidAgentOrbEntrance');
let coreCode = transpiled.slice(0, coreEnd);

// Remove any import lines
coreCode = coreCode.replace(/import\s*\{\s*gsap\s*\}\s*from\s*['"]gsap['"];?\r?\n?/, '');
coreCode = coreCode.replace(/import\s*['"].*?liquid-glass-orb\.css['"];?\r?\n?/, '');
coreCode = coreCode.replace(/import\s*\{[\s\S]*?\}\s*from\s*['"]react['"];?\r?\n?/, '');

const vanillaAdditions = `
function createFluidAgentOrbEntrance(host) {
  const win = host.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
  if (!win) return () => {};
  const preference = win.matchMedia('(prefers-reduced-motion: reduce)');
  if (preference.matches) {
    host.dataset.orbEntered = 'true';
    host.style.opacity = '1';
    return () => {};
  }
  host.style.opacity = '0';
  host.style.setProperty('--agent-entrance-scale', '0.08');
  host.style.transition = 'opacity 0.8s cubic-bezier(0.16, 1, 0.3, 1), transform 0.8s cubic-bezier(0.16, 1, 0.3, 1)';

  let started = false;
  function reveal() {
    if (started || host.dataset.flowReady !== 'true') return;
    started = true;
    win.requestAnimationFrame(() => {
      host.style.opacity = '1';
      host.style.setProperty('--agent-entrance-scale', '1');
      host.dataset.orbEntered = 'true';
    });
  }

  if (host.dataset.flowReady === 'true') {
    reveal();
  } else {
    const observer = new MutationObserver(reveal);
    observer.observe(host, { attributes: true, attributeFilter: ['data-flow-ready'] });
  }
  return () => {};
}

function mountLiquidGlassOrb(target, options = {}) {
  const {
    preset = 'azure',
    state = 'idle',
    size = 76,
    shape = 'circle',
    thinkingAnimation = 'spiral',
    searchingAnimation = 'lens',
    intensity = 1,
    audioLevel = 0.55,
    getAudioLevel = null,
    className = '',
  } = options;

  const container = typeof target === 'string' ? document.querySelector(target) : target;
  if (!container) return null;

  const host = document.createElement('div');
  host.className = \`fluid-glass-gradient fluid-agent-orb \${className}\`.trim();
  host.dataset.shape = shape;
  host.dataset.state = state;
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', \`Liquid Glass Orb: \${agentOrbStateLabels[state] || state}\`);

  const safeSize = Number.isFinite(size) ? Math.max(32, size) : 76;
  host.style.width = \`\${safeSize}px\`;
  host.style.height = \`\${safeSize}px\`;
  host.style.aspectRatio = '1';
  host.style.borderRadius = shape === 'circle' ? '50%' : '16px';
  host.style.position = 'relative';
  host.style.overflow = 'hidden';

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.display = 'block';
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  host.appendChild(canvas);
  container.appendChild(host);

  let currentState = agentState(state);
  let currentPreset = preset;
  let currentAudioLevel = audioLevel;
  let imperativeAudioLevel = null;

  const inputRef = {
    state: currentState,
    thinkingAnimation: agentThinkingAnimation(thinkingAnimation),
    searchingAnimation: agentSearchingAnimation(searchingAnimation),
    searchingCurve: fluidAgentOrbSearchCurveDefaults,
    intensity,
    preserveWhites: true,
    audioLevel: currentAudioLevel,
    getAudioLevel,
  };

  const motion = createAgentMotion(() => ({
    state: inputRef.state,
    thinkingAnimation: inputRef.thinkingAnimation,
    searchingAnimation: inputRef.searchingAnimation,
    searchingCurve: inputRef.searchingCurve,
    intensity: inputRef.intensity,
    preserveWhites: inputRef.preserveWhites,
    audioLevel: inputRef.getAudioLevel?.() ?? imperativeAudioLevel ?? inputRef.audioLevel,
  }));

  const material = {
    fragment: fluidAgentOrbFragment,
    uniformNames: fluidAgentOrbUniforms,
    uniforms: motion.uniforms,
  };

  const presetConfig = fluidAgentOrbPresets[currentPreset] || fluidAgentOrbPresets.azure;
  const tuning = {
    ...fluidGlassGradientDefaults,
    ...presetConfig,
    baseColor: presetConfig.baseColor,
    colorA: presetConfig.colorA,
    colorB: presetConfig.colorB,
    colorC: presetConfig.colorC,
  };

  host.style.setProperty('--gradient-base', tuning.baseColor);
  host.style.setProperty('--gradient-a', tuning.colorA);
  host.style.setProperty('--gradient-b', tuning.colorB);
  host.style.setProperty('--gradient-c', tuning.colorC);

  const engine = createFlowEngine(
    canvas,
    tuning,
    (base, now, moving, dt, h) => motion.frame(base, now, moving, dt, h),
    material,
  );

  createFluidAgentOrbEntrance(host);

  return {
    element: host,
    canvas,
    getState() {
      return currentState;
    },
    getPreset() {
      return currentPreset;
    },
    setState(newState) {
      currentState = agentState(newState);
      inputRef.state = currentState;
      host.dataset.state = currentState;
      host.setAttribute('aria-label', \`Liquid Glass Orb: \${agentOrbStateLabels[currentState] || currentState}\`);
      engine?.invalidate();
    },
    setPreset(newPreset) {
      if (fluidAgentOrbPresets[newPreset]) {
        currentPreset = newPreset;
        const p = fluidAgentOrbPresets[newPreset];
        const nextTuning = {
          ...tuning,
          ...p,
          baseColor: p.baseColor,
          colorA: p.colorA,
          colorB: p.colorB,
          colorC: p.colorC,
        };
        host.style.setProperty('--gradient-base', p.baseColor);
        host.style.setProperty('--gradient-a', p.colorA);
        host.style.setProperty('--gradient-b', p.colorB);
        host.style.setProperty('--gradient-c', p.colorC);
        engine?.update(nextTuning);
      }
    },
    setAudioLevel(level) {
      imperativeAudioLevel = normalizeAudioLevel(level);
      engine?.invalidate();
    },
    setIntensity(val) {
      inputRef.intensity = Math.max(0, Math.min(3, val));
      engine?.invalidate();
    },
    reset() {
      motion.reset();
      engine?.reset();
    },
    dispose() {
      engine?.dispose();
      host.remove();
    },
  };
}

if (typeof window !== 'undefined') {
  window.LiquidGlassOrb = {
    mount: mountLiquidGlassOrb,
    presets: fluidAgentOrbPresets,
    palettes: fluidAgentOrbPalettes,
    states: agentOrbStates,
    stateLabels: agentOrbStateLabels,
    createFlowEngine,
    createAgentMotion,
    fluidAgentOrbFragment,
    fluidAgentOrbUniforms,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    mountLiquidGlassOrb,
    fluidAgentOrbPresets,
    fluidAgentOrbPalettes,
    agentOrbStates,
    agentOrbStateLabels,
    createFlowEngine,
    createAgentMotion,
  };
}
`;

const finalFileContent = `/* 
  Supergence Liquid Glass Orb (ReactDrops Shadcn Registry Item)
  A liquid glass orb for AI interfaces with animated agent states, voice response,
  customizable glass material, and six color palettes.
*/\n` + coreCode + '\n' + vanillaAdditions;

fs.writeFileSync('client/scripts/liquid-glass-orb.js', finalFileContent);
console.log('client/scripts/liquid-glass-orb.js written successfully! Size:', finalFileContent.length);
