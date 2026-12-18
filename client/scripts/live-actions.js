// Shared vocabulary for the workspace and the isolated Electron controller.
// Provider text is always parsed again. It never supplies handles or grants.
const apps = { notepad: 'Notepad', calculator: 'Calculator', paint: 'Paint' };
const panes = ['activity', 'files', 'team', 'memory'];
const placement = {
  left: 'Move to the left half',
  right: 'Move to the right half',
  minimize: 'Minimize',
  maximize: 'Maximize',
  restore: 'Restore',
  focus: 'Bring to the front',
};

export function planLiveAction(raw, target = null) {
  if (
    typeof raw !== 'string' ||
    raw.length > 3000 ||
    /[\u202a-\u202e\u2066-\u2069]/u.test(raw) ||
    [...raw].some((ch) => ch.charCodeAt(0) < 32 && !'\t\r\n'.includes(ch))
  )
    return null;
  const command = raw.trim().replace(/^(?:(?:can|could|would) you |please )+/i, '');
  const key = command
    .toLowerCase()
    .replace(/[.!?]+$/, '')
    .trim();
  let match =
    /^(?:open|show(?: me)?|take me to|go to|switch to|where is|find) (?:(?:the|my) )?(?:workspace )?(activity|files|team|memory)(?: (?:panel|tab))?$/.exec(
      key,
    );
  if (match && panes.includes(match[1]))
    return { op: 'pane', pane: match[1], label: 'Show ' + match[1] + ' in Supergence' };
  if (/^(?:open|show|go to) (?:my )?settings$/.test(key))
    return { op: 'settings', label: 'Open Supergence settings' };
  match = /^(?:draft|prepare|compose)(?: a)?(?: (?:chat )?message)?[ :]+([\s\S]+)$/i.exec(command);
  if (match)
    return {
      op: 'draft',
      text: match[1],
      label: 'Place a draft in an empty chat box',
      detail: 'Nothing will be sent.',
    };
  match =
    /^(?:open|start|launch|show) (?:a |the )?(?:new )?(?:windows )?(notepad|calculator|paint)(?: app)?(?: (?:(?:and |then )?(?:snap|move|put|place) (?:it )?)?(?:to |on )?(?:the )?(left|right)(?: half| side)?)?$/.exec(
      key,
    );
  if (match) {
    const app = apps[match[1]];
    return {
      op: 'open',
      app,
      position: match[2],
      label: 'Open ' + app + (match[2] ? ' on the ' + match[2] : ''),
    };
  }
  match =
    /^(?:write|type|insert) (?:in|into) (?:this|the selected) (?:window|notepad)[ :]+([\s\S]+)$/i.exec(
      command,
    );
  if (match && target?.app?.toLowerCase() === 'notepad' && target.title.startsWith('Untitled'))
    return {
      op: 'fill',
      id: target.id,
      title: target.title,
      label: 'Write in the selected blank Notepad',
      detail: target.title,
      text: match[1],
    };
  match =
    /^(?:(?:open|launch|start) (?:a new )?notepad,? (?:and |then )?(?:write|type|put|enter|add)[ :]+|notepad[ :]+)([\s\S]+)$/i.exec(
      command,
    ) ||
    /^(?:write|type|put|enter|add)[ :]+([\s\S]+?) (?:in|into|on) (?:a new )?notepad[.!]?$/i.exec(
      command,
    ) ||
    /^(?:write|type|put|enter|add) (?:in|into|on) (?:a new )?notepad[ :]+([\s\S]+)$/i.exec(
      command,
    ) ||
    /^(?:make|create|write|take)?\s*(?:a )?note(?: in notepad)?[ :]+([\s\S]+)$/i.exec(command);
  if (match) {
    const text = match[1].trim().replace(/^["“]([\s\S]+)["”]$/, '$1');
    return text
      ? {
          op: 'note',
          app: 'Notepad',
          text,
          label: 'Open Notepad and write',
          detail: 'New blank window only. No save command.',
        }
      : null;
  }
  match =
    /^(?:make |create |write )?(?:a )?checklist(?: in notepad)?(?: for)?[ :]+([\s\S]+)$/i.exec(
      command,
    );
  if (match) {
    const items = match[1]
      .split(/[,\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const text = items.map((s) => '[ ] ' + s).join('\n');
    return text && text.length <= 3000
      ? {
          op: 'note',
          app: 'Notepad',
          text,
          label: 'Create a checklist in Notepad',
          detail: 'New blank window only. No save command.',
        }
      : null;
  }
  match =
    /^(?:(?:snap|move|place|put|dock|send) )?(?:(?:this|the|that|selected|my) )?(?:window |app |it )?(?:to |on )?(?:the )?(left|right)(?: half| side)?(?: of (?:my |the )?screen)?$/.exec(
      key,
    ) ||
    /^(maximize|minimize|restore|focus)(?: (?:this|the|that|selected|my))?(?: window| app| it)?$/.exec(
      key,
    );
  if (!match) return null;
  const op = match[1];
  if (!target)
    return { op: 'choose', label: 'Choose a window to ' + placement[op].toLowerCase() + '.' };
  return { op, id: target.id, title: target.title, label: placement[op], detail: target.title };
}

export function liveWorkspaceAction(action) {
  if (action.op === 'pane' && panes.includes(action.pane)) {
    const toggle = document.querySelector('#sgWorkspacePaneToggle');
    if (toggle && !toggle.checked) toggle.click();
    const tab = document.querySelector('#sgSpaceTab-' + action.pane);
    tab?.click();
    tab?.scrollIntoView({ block: 'nearest' });
    if (tab?.getAttribute('aria-selected') === 'true')
      return { ok: true, message: 'Opened ' + action.pane + ' in Supergence.' };
  } else if (action.op === 'settings') {
    window.openStylesWindow?.('general');
    const dialog = document.querySelector('#supergenceStylesWindow');
    if (dialog && !dialog.hidden && dialog.getClientRects().length)
      return { ok: true, message: 'Opened Settings.' };
  } else if (action.op === 'draft') {
    const input = document.querySelector('#sgCardInput');
    if (!input || !input.isConnected || input.value || !input.getClientRects().length)
      return { ok: false, message: 'Open an empty chat box first. Your draft is unchanged.' };
    input.value = action.text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (input.value === action.text)
      return { ok: true, message: 'Draft ready in chat. Nothing sent.' };
  }
  return { ok: false, message: 'Could not verify the change. Check the workspace.' };
}
