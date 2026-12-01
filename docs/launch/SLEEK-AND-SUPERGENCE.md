# Last things only you can do

The app on this computer is ready to run. A public signed download, a charge you can defend, and a public announcement are not. Those need accounts, money, and a machine that does not already have Supergence. This file is that list.

Local offline mode is a session on this machine. **Connect with Sleek** is free for every registered Sleek account through the end of 29 December 2026 (India time). There is no Neutrino charge. Guest accounts stay out. After that instant, new Sleek access stops. Accounts that were already marked activated before this change still open.

## Already done in the product

- Loopback only. A local session is not labeled as a paid activation.
- Published demo passwords are rejected.
- Disk wipes, encoded PowerShell, download-and-run pipes, and reads of credential files are refused even after an approval.
- Unanswered approvals expire after five minutes.
- A crashed desktop backend restarts up to five times, then stops and points at the log.
- GitHub releases stay prereleases until both Windows and macOS signing secrets are present.
- Background model loops default to off.
- A live mailbox password was removed from a manual test prompt.

## Do these in order

Stop at the first item you cannot finish. Do not announce a download before step 4.

### 1. Mail

On the Silisleek service account, set a new mail password. The old one was removed from source. Send one message to an address you control and confirm it arrives. Repeat with the password blank and confirm nothing is sent.

### 2. Confirm the free month on the live site

The 400-Neutrino Supergence debit is removed in this tree, in both the Python service and the Node service, and on the live pages. https://silisleek.com and https://silisleek.com/supergence say the free month. An account backup was taken before that restart.

1. With a registered account that has zero Neutrinos, connect Supergence. It must open, and the Neutrino balance must stay the same.
2. A guest account must still be refused.
3. On 30 December 2026 the free pass stops by itself. Do not turn the 400 charge back on unless you decide a new price and say so here.

### 3. Signing

Add these secrets to the GitHub repo that runs `.github/workflows/release.yml`:

| Secret | Used for |
| --- | --- |
| `WIN_CSC_LINK` | Windows certificate (base64 PFX or a secret URL electron-builder accepts) |
| `WIN_CSC_KEY_PASSWORD` | Password for that certificate |
| `MAC_CSC_LINK` | Apple distribution certificate |
| `MAC_CSC_KEY_PASSWORD` | Password for that certificate |
| `APPLE_ID` | Apple account that notarizes the app |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for notarization |
| `APPLE_TEAM_ID` | Apple team id |

Buy the Windows code-signing certificate from a public CA. Enroll in the Apple Developer Program for the Mac certificate and notarization. Tag a release. If either platform is unsigned, the GitHub release stays a prerelease.

### 4. A clean install

On a Windows machine that does not already have Supergence, install the signed setup. Check the Start menu shortcut and first-run sign-in. Upgrade in place over a copy that already has a conversation and a project file. Uninstall, confirm the data is still there, and install again.

On a Mac, open the signed disk image, move the app to Applications, and open it from Launchpad. Gatekeeper should allow it. Do not tell anyone to strip the quarantine flag.

Keep `ENABLE_BACKGROUND_LLM_LOOPS` false unless you mean to spend model credits while the app is idle.

### 5. The page people land on

On silisleek.com, before you post anywhere:

1. One sentence, one price, one button. The button goes to the signed download, or to Sleek sign-in if the download is not signed yet.
2. Say the price in one line: free for every registered Sleek account through 29 December 2026. No Neutrino charge. After that date, say that new access has ended until you publish the next offer.
3. Name the model truth: the person brings Ollama or their own OpenAI-compatible key. You do not include model credits.
4. Put a support address on the page and on the receipt email. Read it every day for the first two weeks.
5. Publish a short privacy note: the workspace runs on their machine, provider keys stay in the local encrypted store, Sleek sign-in contacts silisleek.com, and web research contacts outside sites when they use it.
6. There is nothing to refund on Supergence during this month, because it does not charge. Leave other Sleek purchases on their existing refund line.
7. Open the install URL in a private window and complete sign-in yourself. The site currently offers a PowerShell one-liner. Leave that off the public page until the script and the signed installer are the same build you just tested.

### 6. Who to tell, and in what order

Talk to people who will try it this week. A public post with no download and no one watching support will cost you the first impression.

1. Five people you can call. Send the paragraph below. Sit with them on the first session. Write down where they get stuck. Fix that before a wider post.
2. People who already have a Sleek account. They are the only ones who can hit the paid path.
3. One short post on the channel where those people already are. Use the post below. Link the page, not a raw installer file.
4. Reply to every question yourself for two weeks. Do not buy ads until ten people have finished a real task and you know the sentence that made them stay.

### Words you can paste

**Page**

Supergence is a local workspace for chat, voice, files, and approved commands. It stays on your computer. You bring your own model, on this machine or through your own key. It is free for every registered Sleek account through 29 December 2026. There is no Neutrino charge.

**Note to five people**

I am opening Supergence to a few people before a public download. It runs on your computer. You approve commands before they run. You use your own model. If you want the Sleek account path, I will activate it. If you only want to try the local session, say so. I need you to try one real task and tell me where it breaks.

**Post, only after the signed download is on the site**

Supergence is free through 29 December 2026 for every registered Sleek account. It is a local workspace: chat, voice, your files, and commands that wait for your approval. Your model key stays on your machine. There is no Neutrino charge. Details are at https://silisleek.com.

### What to show

Record one silent screen capture, under a minute: open the app, continue in local offline mode or sign in with an activated account, ask for one small change in a real project, approve the command, and show the result. No fake metrics, no neurotransmitter diagram, no claim that it passes a named test count. The November review verified specific workflows. It did not establish a general success rate.

### What not to say

- Do not call it an autonomous company, a self-improving mind, or a model you trained.
- Do not promise background thinking. That loop is off unless you turn it on, and turning it on spends provider credits.
- Do not promise microphone transcription as a tested guarantee. It was outside the acceptance sample.
- Do not publish the unsigned November portable build.
- Do not put mailbox passwords, Sleek passwords, or provider keys in the repo, the site, or a post.

## How you know the launch is real

- A registered Sleek account with zero Neutrinos enters, and the balance does not change.
- On 30 December 2026 a new Sleek sign-in is refused, and still nothing is charged.
- The GitHub release for the tag you shipped is not a prerelease.
- Windows SmartScreen and macOS Gatekeeper open the signed build.
- The site button, the receipt email, and the support inbox all point at the same build.
- Five people finished a task you can name, and you fixed the first thing that stopped them.
