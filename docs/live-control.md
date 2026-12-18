# Supergence Live on Windows

Open **Live** from the workspace toolbar or press **Ctrl+Shift+Space**. Start the orb once and speak. Live uses the default Windows microphone with echo cancellation and noise suppression. The bar shows when it detects speech and when it transcribes locally after a pause. The microphone stays on across requests. Say **Cancel** to interrupt a task and keep listening. Say **Stop listening**, tap the orb, or press **Ctrl+Shift+Backspace** to turn the microphone off and end active work.

For offline English transcription on Windows x64, run `powershell -File scripts/setup-live-speech.ps1` once. It checks the Whisper release and model downloads before placing them in the current user’s Supergence speech directory. Live uses Whisper when installed and can fall back to Windows Speech if the engine is unavailable.

Live starts loading Whisper when speech begins. It waits for roughly half a second of quiet before sending the completed phrase through a local pipe. Short phrases use the prepared process. Longer phrases use a larger audio context. No command runs from a partial transcript. The two-second target for routine local commands is measured from the end of speech to action confirmation. Tasks requiring a remote model depend on provider latency.

The first activation asks for microphone permission for the open Live session. If a provider is configured, you can also enable desktop vision. Live keeps the latest changed desktop frame in memory while you speak. A visual request sends the transcribed instruction, a recent frame spanning the desktop displays, and freshly read accessibility controls from the active app to the provider shown in the permission prompt. Follow-up steps use a fresh view after the prior action. Simple commands such as **Open Calculator** and **Show files**, window placement, and supported navigation can run automatically. Other proposed actions show their target and ask for **Allow**. Say **Allow** to authorize the current proposal by voice. Live follows up through at most five planned steps per instruction.

**Read the text in this window** uses Windows text recognition with the active window image. **Read the text on the screen** uses the desktop image. Both return the text locally. Ask the vision model explicitly when the task needs visual reasoning or when you want to test the configured model.

With desktop vision enabled, **Search for Minecraft on Chrome** opens a Google search in Chrome. Only the query goes to Google. Live skips the desktop image and the vision model for this command. If speech recognition separates **On Chrome** from the search, Live acknowledges it without launching a second search.

Say **Open the first result** while that Google search is active in Chrome. For five minutes after a Live search, Windows can open the first through fifth matching result links without a model request. Live checks the active query and counts external HTTPS links with accessible headings. This ordering can differ from the visual layout. The requested link must be visible.

You can combine these steps by saying **Search for Minecraft in Chrome and open the first result**. Live waits for the matching tab before invoking a link. If you interact with the desktop during navigation, the operation can stop.

An optional `live-model.json` in the active data directory’s `evolution` folder selects a separate model for Live. Set `baseURL` and `chatModel` to the exact active provider URL and chat model, and `model` to the Live model ID. The preference contains no credentials. Live uses the selected provider’s key and shows the effective model in its consent prompt. Changing the endpoint or chat model disables the override. Remove the file to use the chat model again.

While vision is running, a local command takes priority. After eight seconds a new spoken request also replaces the pending vision request. Live ignores speech fragments it cannot identify as requests. Start with **Supergence** to address Live directly if it misses an instruction.

Use the orb, **Escape**, or **Ctrl+Shift+Backspace** to stop work. **Close Live** ends the session. Set `SIS_LIVE_CONTROL=0` before starting the app to turn off the Windows launcher.

## Original developer preview

Built in the Windows checkout on 15 December 2026. The baseline was main at `48e8abe8fc50aca3ea572ecfc9f96952e2b526ee`, one commit ahead of origin/main, with 141 existing status entries. The handoff's companion patch was absent. The existing local scheduler and realtime voice work were already present. This change is local to Supergence.

## Start and rollback

In PowerShell from the repository root, close the development app first. The desktop server serves the built assets.

```powershell
npm run build
$env:SIS_LIVE_CONTROL = '1'
npm run desktop:dev
```

Append `-- --open-live` to the desktop command to open Live on launch. To use the original desktop preview described below, append `-- --legacy-live`. For local Chrome development, set `localStorage.setItem('sg_live_control','1')` on the paired loopback origin and reload. Remove that key and reload to undo the browser opt-in. Chrome has workspace actions only.

## Try the desktop bar

Type an instruction and press Enter. Check the target, operation and any proposed text before choosing **Allow once**. Editing the instruction invalidates the proposal. The top edge drags the bar. The minus button collapses it. The close button ends the session. The question mark shows examples.

To work with an open Windows app, choose its window and select **Inspect window**. You can also enter a question about the selected app. Choose **Preview on device** to see the snapshot and available controls. Use a control locally or approve sending it to the model. **Send with image once** includes the displayed image. **Send controls only** includes the listed accessibility text and controls. Each option includes your instruction and uses the displayed provider. An action still needs separate approval. **Allow & next** applies the current action and opens a fresh window preview for the next step.

Live can press Windows controls, change a checkbox, select an item or fill a supported empty field. The actions depend on the accessibility information each app exposes. Minimized and protected windows cannot be inspected. If a control moves, changes or disappears before approval, inspect the window again.

| Instruction | Effect after approval |
| --- | --- |
| `Show files`, `Show team`, `Show activity`, `Show memory`, `Open Settings` | Open a workspace view. |
| `Draft a message Let's meet at 3` | Fill an empty chat input and leave it unsent. |
| `Open Calculator`, `Open Paint on the right`, `Open Notepad` | Request one named Windows app. Positioning needs a unique new window. |
| **Choose window** → pick a title, then `Move left`, `Move right`, `Maximize`, `Restore`, `Minimize` or `Focus` | Check the original window and verify its new state. The title list stays local. |
| `Note Buy milk`, `Checklist tea, coffee` | Experimental. Require a new blank English-titled Notepad window and one supported editor. A restored document, unsupported editor or manual takeover can block the write. |
| `Type in this window Buy milk` | Experimental. Requires a selected, blank, untitled Notepad. The helper issues no save command. Windows may retain unsaved tabs. |

**Stop** cancels the pending operation. **Escape** stops while Live has focus. Press it twice to end. **Ctrl+Shift+Backspace** stops from another application when the shortcut is available. A manual input change during a guarded Windows operation blocks its next step. Stop cannot reverse an action already applied. Review a new instruction to proceed. The desktop bar runs one approved action at a time.

The Windows microphone needs separate permission for each turn. Windows speech recognition runs locally. Finish with the check mark to review the recognized words, or stop to discard. The microphone times out after 35 seconds and stops on focus loss. **Ask model** shows the configured model and endpoint first. **Send once** sends the instruction with a fixed command translation prompt, without automatically adding any window titles, screen images or audio. A suggestion goes through the same local parser and approval. The provider must support chat completions. There is no unattended screen control, shell, simulated keyboard or generic browser driver.

The [Skydive announcement](https://openai.com/index/meet-skydive/) and [Mac guide](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) informed the floating bar, steering, fast stop and handback. The [capabilities assessment](https://deploymentsafety.openai.com/gpt-6-1-terra/capabilities-assessment) informed review before effects. Supergence uses its own structured commands. It has no Skydive backend, desktop video stream or continuous listening.

| Source | Responsibility |
| --- | --- |
| `client/scripts/workspace-liquid-glass.js`, `client/scripts/task-pulse.js`, `client/styles/workspace-workbench.css` | Main workspace launcher and toolbar layout. |
| `client/live.html`, `client/styles/live-bar.css`, `client/scripts/live-bar.js`, `client/scripts/live-actions.js` | Bar, commands, review, feedback and workspace verification. |
| `electron/main.cjs`, `electron/preload.cjs`, `electron/live/window.cjs`, `electron/live/preload.cjs` | Flag, isolated window, IPC and native microphone prompt. |
| `electron/live/controller.cjs`, `electron/live/native.cjs`, `electron/live/WindowsLive.cs` | Short-lived approval, cancellation and Windows effects. |
| `scripts/build.mjs`, `scripts/build-windows-live.mjs` | Build the Windows helper with .NET Framework 4.x and stage the UI. |
| `server/routes/provider.js`, `server/routes/live-planner.js` | Desktop-only provider preview and bounded one-request plan. |
| `tests/unit/live-bar.test.mjs`, `tests/browser/live-bar.mjs` | Controller, loopback provider, browser and native positioning checks. |

## Optional fixture demo

With Live enabled, set `localStorage.setItem('sg_live_fixtures','1')` on the paired origin and reload. Open **Workspace → Live → Start**. Remove the extra key and reload to hide the fixture tab. The remainder of this section covers that isolated demo.

1. Enter `draft Team update` and review the exact proposed replacement. Choose **Approve**. Enter `checklist Launch` and approve it too. Each takes 12 seconds from approval. The two local destinations are the only available resources.
2. Enter `status`, play a test reply and select **Stop speaking**. Both tasks should keep running. Choose **Stop task** on Checklist. Only Draft should show a verified result. Stop all revokes both pending grants and stops audio. It leaves existing results visible.
3. Propose a new draft and choose **To checklist** during review or execution. The old revision cannot run. Review and approve the new text separately. Edit cancels the pending version and returns its command to the field. A busy destination refuses the edit and the original work stays stopped.
4. Under **Simulate speech**, use **Partial** for captions and interruption, then **Final** to create a proposal. Text in an output panel cannot dispatch commands. Approval always requires a deliberate click or keyboard activation on the current preview.
5. **Push to talk** checks for on-device US English recognition. Tap **Done** to settle a turn. A pause never submits it. Unavailable recognition, permission denial or a cutoff leaves the typed and simulated paths available. The adapter does not install a language pack, upload audio or call the existing cloud-capable recognition fallback. Playback uses an explicitly local voice or visibly simulated captions. Mute also disables simulated speech. End clears both temporary panels. Reopening starts idle.

The local-only check uses [SpeechRecognition.available](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/available_static) and [processLocally](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally). Device support varies. The general Supergence Chat, Dictate and Voice flows keep their existing behavior and provider settings.

## Fixture code and boundaries

| Path | Role |
| --- | --- |
| `client/scripts/workspace-liquid-glass.js` | Adds the loopback-only, top-level Live tab to the existing workspace in `client/index.html`. Uses its keyboard navigation. |
| `client/scripts/workspace-live-control.js` and `client/styles/workspace-live-control.css` | Local UI, trusted activation, exact DOM destination handles, preview, read-back, local playback and teardown. |
| `client/scripts/live-control-session.js` | Platform-independent session, bounded commands, generation and grant checks, per-job cancellation, two named effects and measurements. |
| `client/scripts/live-control-audio.js` | Opt-in local speech adapter, explicit turn finish, echo and stale-event checks. |
| `client/scripts/task-scheduler.js` and `server/services/taskScheduler.js` | Existing scheduler and delayed fixture executor moved into a portable module. The server retains its singleton and named exports. The renderer owns an isolated instance. Completed fixture slots are reclaimed. |
| `package.json` | Unpacks the shared scheduler with the server for Electron packaging. |
| `electron/preload.cjs` and `electron/main.cjs` | Expose a boolean flag and isolate unpackaged desktop tests from registration, background beacons and autostart enrollment. |
| `tests/unit/live-control-session.test.mjs`, `tests/unit/live-control-audio.test.mjs` and `tests/browser/live-control.mjs` | Deterministic race, voice adapter and main-app tests. |

Inspected `electron/main.cjs` (main-frame, sender and origin checks), `electron/preload.cjs` (context bridge), `client/scripts/voice-input.js`, `client/scripts/workspace-liquid-glass.js` and `client/scripts/voice-session.js` (existing recognition, playback, echo and generation logic). Live reuses the voice controller, selection and echo helpers. It does not submit to `/api/sis/unified-turn` or `server/routes/tasks.js`. The app's ordinary background activity is separate. No screen, external tool, account, real agent or arbitrary app actions are exposed. No session automatically resumes.

## Reproduce

```powershell
node --test tests/unit/live-bar.test.mjs tests/unit/live-control-session.test.mjs
node --test tests/unit/live-control-audio.test.mjs tests/unit/voice-realtime-concurrency.test.mjs
npm run test:unit
npm run lint
npm run build
node tests/browser/live-bar.mjs --electron
node tests/browser/live-control.mjs --electron
```

For the Chrome tests, use a fresh PowerShell session. Keep the generated session secret private. Start an isolated server on a free port.

```powershell
$root = Join-Path $env:TEMP ([Guid]::NewGuid().ToString())
$env:SIS_DATA_DIR = Join-Path $root 'data'
$env:SIS_WORKSPACE_DIR = Join-Path $root 'workspace'
$env:SIS_SESSION_SECRET = node -p "require('crypto').randomBytes(32).toString('hex')"
$env:PORT = '3197'
$env:SIS_BASE_URL = "http://127.0.0.1:$env:PORT"
$env:NODE_ENV = 'test'
$server = Start-Job -ArgumentList $PWD.Path -ScriptBlock { param($dir)
  Set-Location -LiteralPath $dir
  npm run server }
```

After the server reports ready, use the same shell and the actual printed port.

```powershell
node tests/browser/live-bar.mjs
node tests/browser/live-control.mjs
$null = Invoke-WebRequest "$env:SIS_BASE_URL/__session?token=$env:SIS_SESSION_SECRET" -SessionVariable pair
$env:SIS_TEST_IDENTITY_COOKIE = $pair.Cookies.GetCookies([Uri]$env:SIS_BASE_URL)['sis_sleek_identity'].Value
npm run test:browser
Stop-Job $server
Remove-Job $server
```

## Windows bar verification

The configured-model test used NVIDIA Inkling 2 Small with a disposable Windows Forms window. The model read a randomly generated code drawn into the window image and proposed filling the Project field. The external app confirmed the exact text after approval. A separate controls-only request changed a checkbox. Local control pressed a button and blocked a stale approval after its label changed.

Run the configured-model check with `node tests/browser/live-bar.mjs --electron --window --configured` after building. Set `SIS_DATA_DIR` to the directory holding the saved provider configuration. This test sends two requests with synthetic content to that provider. Use `node tests/browser/live-bar-vision-e2e.mjs` for the two-step approval flow with a loopback model.

The workspace checks passed in real Chrome at 1440 × 920 and 390 × 844 with reduced motion on the smaller viewport. They cover keyboard preview, invalidation on edit, rejected synthetic approval, creating and preserving a draft, opening Files and ending the session. The general workspace browser smoke check, build and lint passed. The full unit suite passed 468 tests including 20 focused Live tests. Two tests skipped because the AREM key and Windows symlink privileges were unavailable. The planner test used a loopback provider.

An earlier Windows test opened a fresh Notepad window. A restored tab, editor discovery and manual input prevented verification of the test note. No save command was issued. An earlier desktop check also produced a brief speech hypothesis in diagnostic output. Automated desktop tests now block microphone access and omit transcript diagnostics. The interactive Windows bar requires a native prompt for each turn. Live microphone quality, speaker and headset behavior, and the signed installer remain unverified.

## Original fixture baseline and limits

The Windows development build passed the Playwright Electron demo. Chrome passed at 1440 × 1000 and 390 × 844 with the session offline after startup. The smaller run used reduced motion. Both checked keyboard navigation, blocked synthetic approval, two overlapping jobs, status, interruption, selective cancellation, read-back, retargeting, simulated input, mute, end and reload. The general workspace browser smoke test, build and lint passed. The full unit suite passed 461 tests with two skips (no AREM provider key and no Windows symlink privilege). All 13 focused Live tests passed.

The first desktop test exposed an existing registration behavior that saved the temporary profile as the development instance. The original registration was not captured before launch. The development entry was reset to the app's Windows defaults, `%APPDATA%\Supergence` and `C:\Supergence\data`. Subsequent unpackaged test launches set `SIS_ISOLATED_DESKTOP_TEST=1` to skip instance writes, beacon startup and autostart enrollment. The flag has no effect in packaged apps.

These are monotonic in-memory fixture timings in ms from the focused Node test. They measure synchronous event handling and simulated audio cancellation, excluding device, recognition, actual acoustic silence, model, rendering, and the intentional task delay. They are not hardware targets.

| Interval | n | p50 | p95 |
| --- | ---: | ---: | ---: |
| Simulated speech final to proposed output | 50 | 0.0093 | 0.1126 |
| Simulated onset to playback cancel | 50 | 0.0006 | 0.0156 |
| Stop task or End to blocked effects | 100 | 0.0043 | 0.0378 |
| Write to read-back | 50 | 0.0033 | 0.0204 |

50 intentional interruptions, zero early writes, zero false triggers and zero unexpected cutoffs in those 50 simulated turns. Separate tests inject a premature end, a permission denial, unavailable speech, an echo, duplicate or late events, missing or replaced targets, stale revisions, contention and an uncertain write. The latter is reported as unknown. A verified write is never described as undone.

Physical voice go/no-go remains open. Repeat with speakers and then a headset on Windows. Pause mid-command, finish deliberately, interrupt a local reply, deny permission, mute during capture and end during work. Check the device indicator, lack of self-triggering and both panel contents. No physical audio, open-mic reliability, live provider, installer or signed release was certified.
