(function appearingText() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const roots = [
    '#sgCardMessages',
    '#sgVoiceTranscript',
    '#sgComposerContextStatus',
    '#sgComposerVoiceStatus',
    '#sgSpecialistToast',
  ];

  function wordsIn(root) {
    const nodes = [];
    if (!root) return nodes;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (
          !parent ||
          parent.closest(
            'pre, code, .sg-word, .katex, svg, script, style, textarea, input, select, .tasks-running-status-wrap, .tasks-running-timer, .sg-bubble-reactions, .sg-bubble-avatar-badge, .sis-turn-error-banner',
          )
        )
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function reveal(host) {
    if (!host || reduce.matches || host.closest?.('textarea, input, select')) return;
    const nodes = wordsIn(host);
    if (!nodes.length) return;
    const plain = nodes
      .map((node) => node.textContent.trim())
      .join(' ')
      .replace(/\s+/g, ' ');
    if (!plain || plain === host.dataset.appearedText) return;
    const inChat = Boolean(host.closest?.('#sgCardMessages'));
    const isLiveStream =
      !inChat ||
      Boolean(host.closest?.('.is-streaming, .sg-message-arriving')) ||
      document.body.dataset.agentWorking === 'true';
    const extending = Boolean(host.dataset.appearedText) && plain.startsWith(host.dataset.appearedText);
    const seen = extending ? Number(host.dataset.revealedWords || 0) : 0;
    let index = 0;
    const newlyCreated = [];
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      for (const part of node.textContent.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          fragment.append(part);
          continue;
        }
        const word = document.createElement('span');
        word.className = 'sg-word';
        word.textContent = part;
        if (!isLiveStream || index < seen) {
          word.classList.add('is-in');
        } else {
          const delay = Math.min((index - seen) * 0.045, 0.6);
          word.style.animationDelay = `${delay}s`;
          word.addEventListener('animationend', () => word.classList.add('is-in'), { once: true });
          newlyCreated.push(word);
        }
        fragment.append(word);
        index += 1;
      }
      node.parentNode.replaceChild(fragment, node);
    }
    if (newlyCreated.length) {
      setTimeout(() => {
        for (const word of newlyCreated) word.classList.add('is-in');
      }, 1150);
    }
    host.dataset.appearedText = plain;
    host.dataset.revealedWords = String(index);
  }

  function stableHost(node) {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!element) return null;
    return (
      element.closest(
        '.response-body-markdown, .user-query-pill, .chat-stream-notice, .sg-toast-text, .sidebar-conv-item, li, p, h1, h2, h3, [role="status"]',
      ) || element
    );
  }

  function watch(root) {
    if (!root || root.dataset.appearWatch) return;
    root.dataset.appearWatch = '1';
    let lock = false;
    const observer = new MutationObserver((records) => {
      if (lock) return;
      const hosts = new Set();
      for (const record of records) {
        if (record.type === 'characterData') hosts.add(stableHost(record.target));
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.classList?.contains('sg-word')) continue;
          hosts.add(stableHost(node));
        }
      }
      lock = true;
      hosts.forEach(reveal);
      lock = false;
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
  }

  function scan() {
    for (const selector of roots) document.querySelectorAll(selector).forEach(watch);
  }

  let scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      scan();
    });
  }

  scan();
  new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
})();
