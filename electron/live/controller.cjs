const { randomUUID } = require('node:crypto');
const { windowsRequest } = require('./native.cjs');
const { searchPlan, launchSearch, resultNumber } = require('./search.cjs');

function navigationLabel(name) {
  return /^(?:show details|hide details|expand|collapse|next page|previous page|scroll (?:up|down)|zoom (?:in|out))$/i.test(name);
}

function createController({ plan, workspace, model, readText, notify, overlayId, native = windowsRequest, search = launchSearch }) {
  let lastSearch = -Infinity;
  let lastQuery;
  let view = null,
    target = null,
    choices = new Map(),
    pending = null,
    active = null,
    generation = 0,
    ended = false;
  const outdated = () => ({ ok: false, stale: true, message: 'This request expired.' });
  function revoke() {
    generation++;
    view = null;
    pending = null;
    active?.abort.abort();
    active = null;
  }

  function review(text) {
    const action = plan(text, target);
    if (!action)
      return {
        ok: false,
        message: 'Try “Open Calculator”, “Note buy milk” or choose a window to move.',
      };
    if (action.op === 'choose') return { ok: false, choose: true, message: action.label };
    return propose(action);
  }
  function propose(action) {
    const grant = randomUUID();
    pending = { grant, action, expires: Date.now() + 90000 };
    return { ok: true, grant, label: action.label, detail: action.detail, text: action.text };
  }
  function controlProposal(snapshot, choice, followup, apply = propose) {
    if (typeof choice?.answer === 'string' && choice.answer.trim() && choice.answer.length <= 3000)
      return { ok: true, answer: choice.answer };
    const control = Number.isSafeInteger(choice?.control) && snapshot.records[choice.control - 1];
    if (!control?.key || !['Press', 'Select', 'Check', 'Uncheck', 'Fill'].includes(control.verb))
      return { ok: false, message: 'No matching control. Review the window again.' };
    const text = control.verb === 'Fill' ? choice.text : undefined;
    if (
      (control.verb === 'Fill' &&
        (typeof text !== 'string' ||
          !text.trim() ||
          text.length > 2000 ||
          /[\p{Cc}\p{Cf}]/u.test(text))) ||
      (control.verb !== 'Fill' && choice.text)
    )
      return { ok: false, message: 'The proposal did not match the selected control.' };
    const name = control.name;
    if (snapshot.records.filter((c) => c.name === name && c.verb === control.verb).length !== 1)
      return { ok: false, message: 'Several controls share this label. Choose one in the app.' };
    return apply({
      op: 'control',
      id: target.id,
      title: target.title,
      key: control.key,
      label: control.verb + ' “' + name + '”',
      text,
      detail: target.app + ' · ' + target.title,
      followup,
      viewControl: { name, verb: control.verb },
    });
  }

  async function voiceTurn({ run, signal, valid, job, digest }) {
    const speech = await run({ op: 'listen', automatic: true });
    if (!valid()) return outdated();
    if (!speech.ok) return speech;
    return handleSpeech(speech.text, { run, signal, valid, job, digest });
  }

  function windowAction(action) {
    return ['left', 'right', 'maximize', 'minimize', 'restore', 'focus'].includes(action.op);
  }

  function textScope(text) {
    if (/^what (?:does|do) (?:the )?(?:text (?:on|in) )?(?:this|the|my) (?:active |current |test )?(window|desktop|screen) say[.!?]*$/i.test(text))
      return /window say/i.test(text) ? 'window' : 'screen';
    const match = /^(?:(?:please|can you|could you) )*(?:read|show) (?:me )?(?:the )?(?:visible )?text(?: (?:on|in|from) (?:the |this |my )?((?:active |current |test )?window|screen|desktop))?[.!?]*$/i.exec(text);
    if (!match) return null;
    return /^(?:screen|desktop)$/i.test(match[1] || '') ? 'screen' : 'window';
  }

  async function readVisibleText(scope, { run, signal, valid, frame }) {
    notify({ readingText: true });
    let result;
    if (scope === 'window') {
      result = await run({ op: 'readWindow', id: overlayId });
    } else {
      const front = await run({ op: 'front', id: overlayId });
      if (!valid()) return outdated();
      if (!front.ok) return front;
      const cached = frame?.();
      const shot = cached && cached.targetId === (front.target?.id ?? null)
        ? { ok: true, jpeg: cached.jpeg } : await run({ op: 'desktop', id: overlayId });
      if (!valid()) return outdated();
      if (!shot.ok || !shot.jpeg)
        return { ok: false, message: shot.message || 'That view has no readable image.' };
      result = await readText(shot.jpeg, signal);
    }
    if (!valid()) return outdated();
    return result.text
      ? { ok: true, answer: result.text, engine: 'windows-ocr' }
      : { ok: false, message: result.message || 'Windows couldn’t find visible text.' };
  }

  async function handleSpeech(transcript, { run, signal, valid, job, digest, handsFree, frame }) {
    const text = typeof transcript === 'string' ? transcript.trim() : '';
    if (!text) return { ok: false, message: 'No speech heard. Tap the orb to try again.' };
    if (text.length > 3000) return { ok: false, message: 'Try a shorter instruction.' };
    if (/^(?:stop|cancel|never mind)[.!]?$/i.test(text)) return { ok: true, message: 'Stopped.' };
    notify({ thinking: true });
    target = null;
    const scope = readText && textScope(text);
    if (handsFree && digest) {
      const planSearch = searchPlan(text);
      if (planSearch) {
        const { query, number } = planSearch;
        const result = await search(query);
        if (!valid()) return outdated();
        if (result.ok) {
          lastSearch = performance.now();
          lastQuery = query;
          if (number) {
            job.kind = 'approve';
            const next = await run({ op: 'searchResult', id: overlayId, text: query, number, automatic: true });
            return valid() ? next : outdated();
          }
        }
        return result;
      }
      const number = resultNumber(text);
      if (number) {
        if (!lastQuery || performance.now() - lastSearch > 300000)
          return { ok: false, message: 'Start a Chrome search with Live first.' };
        job.kind = 'approve';
        const result = await run({ op: 'searchResult', id: overlayId, text: lastQuery, number });
        return valid() ? result : outdated();
      }
      if (lastQuery && /^(?:(?:please|(?:can|would|could) you) )*(?:open|click(?: on)?) (?:the )?(?:\w+ )?link from the search[.!?]*$/i.test(text))
        return { ok: false, message: 'Which result? Say “Open the first result” or “Open the second result”.' };
      if (/^(?:(?:on|in|into|using) )?(?:google )?chrome(?: browser)?[.!?]*$/i.test(text))
        return performance.now() - lastSearch < 10000
          ? { ok: true, message: 'Sent the search to Chrome.' }
          : { ok: false, message: 'What should I search for in Chrome?' };
    }
    if (scope && digest) return readVisibleText(scope, { run, signal, valid, frame });
    let action = plan(text);
    if (action?.op === 'choose' || /\b(?:this window|this notepad)\b/i.test(text)) {
      const front = await run({ op: 'front', id: overlayId });
      if (!valid()) return outdated();
      target = front.target || null;
      action = plan(text, target);
    }
    if (action?.op === 'pane' || (action?.op === 'open' && (!action.position || handsFree)) ||
        (handsFree && action && (windowAction(action) || action.op === 'settings'))) {
      job.kind = 'approve';
      return perform(action, { run, signal, valid });
    }
    if (action && action.op !== 'choose') return propose(action);
    if (!digest)
      return { ok: false, message: 'Try “Open Calculator” or use desktop vision in a new Live session.' };
    return desktopPlan({ text, digest, completed: [], handsFree, frame }, { run, signal, valid });
  }

  async function desktopPlan(goal, { run, signal, valid }) {
    const { text, digest, completed } = goal;
    notify({ readingDesktop: true });
    let context;
    let direct;
    const label = !completed.length && goal.handsFree &&
      /^(?:(?:please|can you|could you) )?(?:(?:click|press|select|tap)(?: on)? (?:the )?)?(.+?)(?: button)?[.!?]*$/i.exec(text)?.[1];
    const explicit = label && /^(?:(?:please|can you|could you) )?(?:click|press|select|tap)\b/i.test(text);
    const matchControl = label && (explicit || navigationLabel(label));
    if (!completed.length && (goal.frame?.() || matchControl)) {
      const observed = await run({ op: 'observe', id: overlayId });
      if (!valid()) return outdated();
      if (!observed.ok) return observed;
      const cached = goal.frame?.();
      if (matchControl && observed.target) {
        const matches = observed.controls.filter(c => c.key && c.verb !== 'Fill' &&
          c.name.toLowerCase() === label.toLowerCase());
        if (matches.length > 1)
          return { ok: false, message: 'Several controls share this label. Which one do you mean?' };
        if (matches.length === 1) {
          context = observed;
          direct = { control: observed.controls.indexOf(matches[0]) + 1 };
        }
      }
      if (!direct && cached && cached.targetId === (observed.target?.id ?? null)) {
        context = { ...observed, jpeg: cached.jpeg };
        notify({ warmFrameUsed: true });
      }
    }
    context ??= await run({ op: 'desktop', id: overlayId });
    if (!valid()) return outdated();
    if (!context.ok) return context;
    target = context.target || null;
    const records = context.controls;
    const controls = records.map(({ name, verb, state }, index) => ({
      id: index + 1,
      name,
      verb,
      state,
    }));
    // Hold only the newest observation while the provider works. Effects still
    // read back the real control and the next plan gets a post-action frame.
    const watching = new AbortController();
    const watchSignal = AbortSignal.any([signal, watching.signal]);
    let latest = context;
    let capturing = false;
    const timer = !direct && goal.handsFree && !goal.frame ? setInterval(async () => {
      if (capturing || watchSignal.aborted) return;
      capturing = true;
      try {
        const frame = await native({ op: 'desktop', id: overlayId }, watchSignal).result;
        if (!watchSignal.aborted) latest = frame;
      } catch {
        latest = { ok: false };
      } finally {
        capturing = false;
      }
    }, 1600) : null;
    let response;
    const stillWaiting = setTimeout(() => {
      if (!valid()) return;
      active.slowVision = true;
      notify({ visionStillWaiting: true });
    }, 8000);
    try {
      if (!direct) notify({ planningDesktop: true });
      response = direct || await model({
        text,
        digest,
        view: { desktop: true, controls, jpeg: context.jpeg, completed },
      }, signal);
    } finally {
      if (valid()) active.slowVision = false;
      clearTimeout(stillWaiting);
      clearInterval(timer);
      watching.abort();
    }
    if (!valid()) return outdated();
    if (response.error) return { ok: false, message: response.error };
    const followup = response.more === true && completed.length < 4 ? goal : undefined;
    const apply = async (action) => {
      const control = action.viewControl;
      const navigation = control && control.verb !== 'Fill' && navigationLabel(control.name);
      if (!goal.handsFree || !(navigation || action.op === 'open' || windowAction(action)))
        return propose(action);
      if (action.id) {
        const recent = goal.frame?.();
        if ((recent && recent.targetId !== action.id) || !latest.ok || latest.target?.id !== action.id ||
            (action.key && !latest.controls.some(({ key }) => key === action.key)))
          return { ok: false, message: 'The desktop changed. Say the instruction again.' };
        const front = await run({ op: 'front', id: overlayId });
        if (!valid()) return outdated();
        if (front.target?.id !== action.id)
          return { ok: false, message: 'The active app changed. Say the instruction again.' };
      }
      return perform(action, { run, signal, valid });
    };
    if (response.command) {
      const action = plan(response.command, target);
      return action && action.op !== 'choose'
        ? apply({ ...action, followup })
        : { ok: false, message: 'That action is unavailable in the active app.' };
    }
    if (response.control && !target) return { ok: false, message: 'No active app control found.' };
    return controlProposal({ records }, response, followup, apply);
  }

  async function perform(action, { run, signal, valid }) {
    if (!valid()) return outdated();
    active.kind = 'approve';
    const { followup, viewControl, ...effect } = action;
    notify({ step: effect.label });
    let result;
    if (['pane', 'draft', 'settings'].includes(effect.op)) {
      result = await workspace(effect, signal);
    } else {
      result = await run(effect);
      if (!valid()) return outdated();
      if (result.ok && result.target) target = result.target;
      if (result.ok && effect.position) {
        if (!result.target)
          return { ok: false, message: 'Opened. No window was identified for moving.' };
        notify({ step: effect.app + ' opened. Moving ' + effect.position + '…' });
        result = await run({
          op: effect.position,
          id: target.id,
          title: target.title,
          stamp: result.stamp,
        });
        if (!valid()) return outdated();
        if (!result.ok) result.message = effect.app + ' opened. ' + result.message;
      }
    }
    if (!valid()) return outdated();
    if (followup && result.ok) {
      const completed = [...followup.completed, effect.label];
      const next = await desktopPlan({ ...followup, completed }, { run, signal, valid });
      return valid() && !next.ok ? { ...next, message: result.message + ' ' + next.message } : next;
    }
    return { ok: result.ok, message: result.message, title: target?.title };
  }

  async function handle(type, payload) {
    if (ended) return outdated();
    if (type === 'end') {
      ended = true;
      revoke();
      choices.clear();
      target = null;
      return { ok: true };
    }
    if (type === 'stop') {
      const executing = active?.kind === 'approve';
      revoke();
      return {
        ok: true,
        message: executing ? 'Stopped. Check the app for changes already made.' : 'Stopped.',
      };
    }
    if (type === 'finish') {
      if (active?.kind === 'listen') active.device?.finish();
      return { ok: true };
    }
    if (type === 'invalidate') {
      pending = null;
      view = null;
      if (['plan', 'inspect', 'provider'].includes(active?.kind)) revoke();
      return { ok: true };
    }
    if (type === 'select' && !active) {
      if (payload !== null && !choices.has(payload)) return outdated();
      revoke();
      target = choices.get(payload) || null;
      choices.clear();
      return { ok: true, title: target?.title };
    }
    if (type === 'review' && !active) {
      revoke();
      return review(payload);
    }
    if (active) return { ok: false, message: 'Stop the current action before starting another.' };
    if (
      !['list', 'listen', 'voice', 'utterance', 'plan', 'provider', 'approve', 'inspect', 'localControl'].includes(type)
    )
      return outdated();
    if (
      type === 'approve' &&
      (!pending || payload !== pending.grant || Date.now() > pending.expires)
    )
      return outdated();
    const snapshot = view;
    if (type === 'inspect' && !target) return outdated();
    if (type === 'localControl' || (type === 'plan' && payload?.token !== undefined)) {
      if (
        !target ||
        !snapshot ||
        snapshot.token !== payload?.token ||
        snapshot.id !== target.id ||
        Date.now() > snapshot.expires
      )
        return outdated();
    }
    const action = pending?.action;
    revoke();
    if (type === 'localControl')
      return controlProposal(snapshot, { control: payload.control, text: payload.text });
    const rev = generation;
    const job = { kind: type, abort: new AbortController() };
    active = job;
    const { signal } = job.abort;
    const valid = () => !ended && rev === generation && !signal.aborted;
    const run = (command) => {
      if (!valid()) return Promise.resolve(outdated());
      job.device = native(command, signal, (update) => {
        if (valid()) notify(update);
      });
      return job.device.result;
    };
    try {
      if (type === 'voice') return await voiceTurn({ run, signal, valid, job, digest: payload?.digest });
      if (type === 'utterance')
        return await handleSpeech(payload?.text, {
          run, signal, valid, job, digest: payload?.digest, handsFree: true, frame: payload?.frame,
        });
      if (type === 'inspect') {
        const result = await run({ op: 'inspect', id: target.id, title: target.title });
        if (!valid()) return outdated();
        if (!result.ok) return result;
        const provider = await model(null, signal).catch(() => null);
        if (!valid()) return outdated();
        const records = result.controls.slice(0, 75);
        const controls = records.map(({ verb, state, name }, i) => ({
          id: i + 1,
          verb,
          state,
          name,
        }));
        const token = randomUUID();
        view = {
          token,
          id: target.id,
          records,
          controls,
          jpeg: result.jpeg,
          digest: provider?.digest,
          expires: Date.now() + 90000,
        };
        return {
          ok: true,
          token,
          title: target.title,
          controls,
          jpeg: result.jpeg,
          provider: provider?.digest ? provider : null,
        };
      }
      if (type === 'list') {
        target = null;
        choices.clear();
        const result = await run({ op: 'list' });
        if (!valid()) return outdated();
        if (!result.ok) return result;
        for (const window of result.windows.slice(0, 100)) {
          if (window.title !== 'Supergence Live') choices.set(randomUUID(), window);
        }
        return {
          ok: true,
          windows: [...choices].map(([key, t]) => ({ key, title: t.title, app: t.app })),
        };
      }
      if (type === 'provider' || type === 'plan') {
        if (
          type === 'plan' &&
          (typeof payload?.text !== 'string' ||
            !payload.text.trim() ||
            payload.text.length > 3000 ||
            typeof payload.digest !== 'string' ||
            payload.digest.length !== 64)
        )
          return outdated();
        const body = type === 'plan' ? { text: payload.text, digest: payload.digest } : null;
        if (body && payload.token !== undefined) {
          if (snapshot.digest !== payload.digest || (payload.image === true && !snapshot.jpeg))
            return outdated();
          body.view = {
            controls: snapshot.controls,
            jpeg: payload.image === true ? snapshot.jpeg : null,
          };
        }
        const response = await model(body, signal);
        if (!valid()) return outdated();
        if (response.error) return { ok: false, message: response.error };
        if (body?.view) return controlProposal(snapshot, response);
        return type === 'provider' ? { ok: true, ...response } : review(response.command);
      }
      if (type === 'listen') {
        const result = await run({ op: 'listen' });
        return valid() ? result : outdated();
      }
      return await perform(action, { run, signal, valid });
    } catch {
      return valid()
        ? { ok: false, message: 'Unavailable. Check the app or try a local command.' }
        : outdated();
    } finally {
      if (active === job) active = null;
    }
  }
  const isLocalCommand = (text) => Boolean(searchPlan(text) || resultNumber(text) || (readText && textScope(text))) ||
    ['pane', 'settings', 'open'].includes(plan(text)?.op);
  return { handle, isLocalCommand, waitingForVision: () => Boolean(active?.slowVision) };
}
module.exports = { createController };
