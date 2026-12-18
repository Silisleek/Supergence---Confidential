# Supergence first-user review

Scope covers the local desktop engine and browser workspace in SIS1.0. [Source checklist](https://x.com/LDT0545/status/2133316686157611487). [HTTP declarations and middleware](first-user-routes.md).

## 1. Account access

A fresh install can start without an API key. Setup explicitly offers Sleek or local mode. It does not silently sign someone back in on refresh. A remote rejection or outage no longer provisions a local account. Existing local credentials and explicit slk- local IDs use the local store. Direct sign-in, startup and chat have request guards. Sessions use HttpOnly cookies, and instance pairing is scoped by port. Logout revokes the identity and closes its active connection.

Chrome checked unreachable Sleek, local entry, logout and refresh. Real registration, reset emails, hosted login and activation depend on Sleek and were not exercised. Local mode assumes a trusted OS user. Anyone who can use an unlinked local engine can open its offline workspace.

## 2. Workspace ownership

One engine shares conversations, browser state, files and provider settings. The first named sign-in claims the existing directory, including offline work. It ends offline sessions. Another account needs its own SIS_DATA_DIR and SIS_WORKSPACE_DIR, with a separate browser profile or OS user for concurrent use. Signing out does not release ownership. No files are automatically divided among users. This is a single-user desktop design.

A single valid legacy named session can establish the owner. Multiple active legacy identities without an owner lock the directory for migration. Keep the original intact. Start each user with clean separate directories, sign them in, and import only files attributable to that user. Never remove the ownership marker to switch accounts. Back up security/workspace-owner.sha256 with any linked data backup. An existing unlinked directory without valid named sessions cannot establish historical ownership automatically.

An isolated compiled server accepted the owner's write, read and re-login. It denied a second named account, an old offline session, new offline access and a logged-out cookie. Unit coverage includes restart and ambiguous legacy state.

## 3. Model costs

The main model gateway, model discovery and provider checks share process-wide fixed windows. SIS_MODEL_CALLS_PER_MINUTE defaults to 120 and SIS_MODEL_CALLS_PER_DAY to 2000. Chat starts have a separate 30 per minute guard. Model fallback lists are bounded. The new setup form clears an entered key on destination changes. A dummy key was used to verify switching.

Counters reset at restart and count calls. Tokens, service-specific tools, separate processes and other paid integrations can still incur charges. Set vendor spend limits before exposing production credentials. No paid provider calls were made by the isolated onboarding checks.

## 4. Unexpected input

The server checks malformed authentication and chat bodies, empty messages, ID shape, history type, the 200,000 character message ceiling, titles, voice payloads and empty attachments. Conversation uploads allow at most five files totaling 10 MiB. The general JSON parser still allows 50 MB for encoded media. An empty streamed chat returned 400 in both browser sizes.

## 5. Repeated actions

A stable requestId on a first unified chat turn maps retries to one conversation and the existing turn ledger. Independent sends without a shared request ID remain distinct. Sign-in buttons disable during submission. This does not guarantee exactly-once tool execution after a crash. Hosted subscription processing belongs to Sleek. No real transactions or webhook replays were tested.

## 6. Phones and setup

Setup uses the workspace composer. Enter advances setup, Shift+Enter inserts a line break, and the dial responds to clicks, drag, wheel and arrow keys. The model menu uses provider presets or a custom endpoint. It never enumerates private provider profiles before sign-in. The model is activated after authentication. A failed save returns to the provider form for correction or clearing. Microphone and attachments are available inside the workspace.

The draft lives in memory during setup. Reloading setup discards it. The authenticated transition uses a single-use tab storage entry with a two-minute validity window and a random fragment in the URL. The fragment contains no message text. The workspace removes the entry and fragment while restoring the text in a new conversation. It waits for an explicit send. The effort level uses the existing workspace preference. Motion follows the browser's reduced motion setting. The in-app setup dialog uses matching navigation and font choices. Chrome checks covered 390 and 1440 CSS pixels, reduced motion, connection errors, workspace entry and the composer. Physical phones, Safari and the Electron installer remain release checks.

## 7. Errors

Selected POST routes emit [workspace-request] records with route, status, failure flag and elapsed milliseconds. The records omit request bodies, prompts, cookies, URL queries and keys. Check for 429, 499, 5xx and failed streamed turns. These are local diagnostics. Other existing tool logs require separate review before sharing. External monitoring and alert delivery were not configured.

## 8. Regression and restore

Run npm run lint, npm run build and the unit tests with isolated Supergence/data and Supergence/workspace paths. On a memory-constrained machine run node --import ./server/security/loader-hook.js --test --test-concurrency=2 "tests/unit/*.test.mjs". The browser first-users script requires SIS_ISOLATED_TEST=1 and SIS_BASE_URL pointing to an isolated 127.0.0.1 port with an unreachable loopback SILISLEEK_ORIGIN. Never use the user's open workspace as a fixture. The build smoke check verifies the served controller against dist and the workspace stylesheet against its real URL.

A scoped pre-change copy of 90 JSON, JSONL and SQLite files was restored into a temporary directory and checked for byte equality, JSON readability and SQLite integrity. It omits browser profiles, security material, evolution data, chat workspaces and saved sessions. It cannot restore a complete installation. For full recovery stop the engine, preserve both directories and ownership metadata privately, restore to unused paths, and verify ownership and representative chats before switching over. Keep the original untouched until validation succeeds.

The Electron file allowlist is covered by a manifest test. A signed installer and first install on another Windows machine still need validation.
