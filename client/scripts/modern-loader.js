(() => {
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderModernLoader(text = 'Thinking...', options = {}) {
    return `
      <div class="sg-agent-thinking-pill" role="status" aria-label="${escapeHtml(text)}">
        <span class="sg-agent-thinking-dots" aria-hidden="true">
          <span class="sg-agent-dot sg-dot-1"></span>
          <span class="sg-agent-dot sg-dot-2"></span>
          <span class="sg-agent-dot sg-dot-3"></span>
        </span>
        <span class="sg-agent-thinking-label">${escapeHtml(text)}</span>
        <span class="sg-agent-shimmer-sweep" aria-hidden="true"></span>
      </div>
    `;
  }

  function createModernLoader(text = 'Thinking...', options = {}) {
    const temp = document.createElement('div');
    temp.innerHTML = renderModernLoader(text, options);
    return temp.firstElementChild;
  }

  window.renderModernLoader = renderModernLoader;
  window.createModernLoader = createModernLoader;

  window.showWorkspaceSkeleton = (container, text, variant = 'rows') => {
    if (!container) return () => {};
    container.querySelector(':scope > .sg-skeleton')?.remove();
    const placeholder = document.createElement('div');
    placeholder.className = `sg-skeleton sg-skeleton-${variant}`;
    placeholder.setAttribute('role', 'status');
    const label = document.createElement('span');
    label.className = 'sg-skeleton-label';
    label.textContent = text;
    placeholder.append(label);
    const shapes = document.createElement('div');
    shapes.className = 'sg-skeleton-shapes';
    shapes.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 4; i++) shapes.append(document.createElement('span'));
    placeholder.append(shapes);
    container.setAttribute('aria-busy', 'true');
    container.prepend(placeholder);
    return () => {
      if (placeholder.parentElement !== container) return;
      placeholder.remove();
      container.removeAttribute('aria-busy');
    };
  };
})();
