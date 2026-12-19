# Phone — design brief

- **Produced by:** `/interview`, 2026-12-08, 4 rounds.
- **Subject:** controlling Canopy from a phone. The phone sees every session on each of the user's own Macs, with
  its light. It reads what a waiting session asks and answers it. It sends prompts, and starts and stops sessions. It
  gets a push when a session needs the user. It reaches Canopy over the user's own VPN.
- **Seed:** the maintainer's note: "dream would be to be able to control canopy from my phone. could control any
  canopy on an installed device that i am approved to control." Claude Code's own Remote Control was offered as a
  quick win (each session started with `--remote-control`) and declined in favour of a Canopy-level design.
- **Next step:** after Phase 5 (maintainer), `/sprint-plan 6.1 phone-watch` with this brief as seed (see *Roadmap
  implications*).
- **Amended 2026-12-19** (`/canopy:interview`, 4 rounds): a review against Canopy as built through Fly (7.1, 7.2,
  7.7, 7.8), leads and the batch modes (7.3 to 7.6), the session API and *Activity*, and a new requirement: two Macs,
  a work laptop and a home Mac mini used one at a time, both driven from one phone. **[The amendment](#amendment-of-2026-12-19)
  wins where it differs** from what is above it; each decision it changes carries a pointer.

## Terrain (what is physically here)

- **Canopy today** (v0.2.0):
  - Electron; main owns the PTYs and the hook socket. The window is sandboxed and reaches the machine only through
    `CanopyApi`, each call checked in main (ADR 0007).
  - Hooks report one way to a Unix socket (ADRs 0003, 0006). The lights come from hooks plus the session registry,
    in the Claude adapter (ADR 0004).
  - No network listener of any kind.
  - Load-bearing **product rule** (`CLAUDE.md`): "Nothing leaves the user's machine. No telemetry, no network calls
    except those the user asks for."
  - Notifications and the Dock badge (sprint 1.3) are on hold until there's demand.
- **The plans brief** (decision 12) makes every action a *session* asks of Canopy wait for a confirm in the window
  (step 5.4, the session API). Actions the user takes from the phone are the user's own, not a session's request, so
  that rule doesn't cover them; this brief adds its own guard (decision 6).
- **The hooks Canopy already gets carry structure a phone view can use** (as the reference and E1 describe them; each
  to be confirmed by a trial, see *Pre-registered criteria*):
  - `PermissionRequest` names the tool and its input (the command, the file).
  - A question from `AskUserQuestion` passes `PreToolUse` with its questions and options.
  - `Notification` carries a message.
  - Answering is keys typed into Claude's terminal UI, which changes between Claude Code versions.
- **Comparable tools** (researched 2026-12-08):

  | Tool | How it works | License |
  |---|---|---|
  | Claude Code Remote Control | Per session, through Anthropic's servers; the transcript is stored there; not end-to-end | Proprietary |
  | Happy | Its own end-to-end encrypted relay (self-hostable), QR pairing, native apps; hands control between phone and desktop by restarting the session | MIT |
  | VibeTunnel | A web terminal served on the Mac, reached over Tailscale Serve, with Web Push | MIT |
  | Omnara | Abandoned wrapping the CLI as unmaintainable against Claude Code updates; now a hosted agent platform | Apache-2.0 |
  | Paseo, CloudCLI | Phone control of local agents | AGPL, GPL: ideas only, never code |

  Every tool shares the same limit: the host must stay awake and online.
- **Web Push on iPhone:**
  - It works for a home-screen web app on iOS 16.4 or later, over HTTPS, with a service worker and VAPID keys.
  - The message passes Apple's push service, encrypted (RFC 8291). Apple sees timing and metadata.
- **Tailscale Serve:**
  - `tailscale serve <port>` gives a local port an HTTPS address that only the tailnet's devices can reach.
  - It needs HTTPS certificates turned on for the tailnet. Its certificate puts the machine's tailnet name in public
    Certificate Transparency logs.
- **The maintainer's machine:** no personal VPN is set up yet, and Tailscale isn't installed. 6.1 opens with the VPN
  trial.

## Decisions

1. **The phone does everything the window's session list does** (maintainer). *Amended 2026-12-19: the phone is
   Fly's, with Canopy's session pinned, and Plans, Activity and Usage (A1, A8).*
   - sees each session's light, label, branch, context and age;
   - reads what a waiting session asks: the permission request or question with its options, or the last reply;
   - answers prompts and questions;
   - sends a prompt into a session;
   - starts and stops sessions.
2. **Reach: anywhere, over the user's own VPN.** *Amended 2026-12-19: WireGuard is tried beside Tailscale (A4).*
   Tailscale Serve is the supported, documented path. Canopy listens
   only on `127.0.0.1`, and Tailscale gives it an HTTPS address inside the user's tailnet. Canopy runs no relay and
   nothing on the public internet; other VPNs aren't excluded, but only Tailscale is documented and tested.
3. **The user's own Macs only.** One person, several machines. Other people's Canopy, and teammates controlling
   yours, are deferred.
4. **Pairing is a QR code per Mac, revocable.**
   - Canopy's Settings shows a one-time QR code, and the phone keeps a device secret for that Mac.
   - Each Mac lists its paired phones and revokes any of them.
   - The VPN is a second fence, not the only one: every request without a valid device secret is refused.
5. **One tap for every action** (maintainer). *Amended 2026-12-19: it covers Canopy's asks and a batch's start in
   any mode (A5).* Pairing, the VPN and the phone's own lock are the gate; no extra Face ID
   or passkey per action. Accepted trade-off: an unlocked, stolen phone can act on every paired Mac until it's
   revoked (decision 7's kill switch, or revoking it per Mac).
6. **In the window** (accepted as recommended). *Amended 2026-12-19: the Remote actions log is Activity's rows
   (A7).*
   - Phone control is **off** until turned on in Settings.
   - A visible indicator shows while a phone is connected.
   - A *Remote actions* log lists everything done from a phone: what, which session, which device, when.
   - One click disconnects every phone.
7. *Amended 2026-12-19: one app that any paired Mac serves, holding every Mac (A2).* **The phone app is a web app
   each Canopy serves** (a PWA, added to the home screen): no App Store, no signing,
   React and TypeScript as the window, iPhone and Android alike.
8. **The phone shows cards, with a terminal as the fallback.** *Amended 2026-12-19: the terminal is read-only (A6).*
   - A session's card is built from hooks: the request or question with its options as buttons, and a text box to
     send a prompt.
   - A live terminal view of the session covers what the cards don't: an unknown dialog, reading back.
9. **One list of every paired Mac's sessions**, grouped by Mac, then repo. *Amended 2026-12-19: from 6.1, with an
   asleep Mac's last snapshot greyed (A2, A3).* Pairing a second Mac adds it to the same
   app; each Mac keeps its own pairing and revocation.
10. *Amended 2026-12-19: awake while a turn runs or a card waits (A9).* **The Mac stays awake** while phone control
    is on and a session is running, and is released otherwise. Settings
    says so. macOS won't let an app keep a Mac awake with its lid closed on battery; that's documented, not fought.
11. **Push notifications, opt-in.** *Amended 2026-12-19: what sends one, and a per-Mac choice of what it names
    (A10).*
    - Web Push from each Mac, off by default.
    - Turning push on says what leaves the machine.
    - A push names the session and its state ("canopy · fix tests — needs you"). It never carries a command, a file
      or the question's text.
12. **The product rule changes** (maintainer). *Amended 2026-12-19: more rules change with it (A5, Touchpoints of
    the amendment).* "Nothing leaves the user's own devices. Phone control (off by default)
    reaches Canopy only over the user's own VPN; opt-in push passes Apple's or Google's push service, encrypted, with
    session and state only."
13. **Order:** *Amended 2026-12-19: several Macs from 6.1, and Phase 6 before Phase 8 (A2, A11).*
    1. watch (read-only);
    2. push;
    3. act;
    4. several Macs.

    Typing into sessions, the riskiest and most version-dependent part, comes after the safe parts are proven.
    Phase 6 runs after Phase 5 (maintainer), so 5.4's session API exists by then.

*Note, 2026-12-13 ([Fly brief](fly-design-brief.md), decision 7; sprints 7.1 and 7.2 amended this date):* Phase 7's
*Fly* page comes first, and Phase 6 carries it over the network.
- **Decision 8's cards become Fly's.** Each kind of Claude's dialogs is answered by a hook's reply, not by typed keys
  (the Fly brief's hook trial of 2026-12-11): a permission prompt with *Allow*, *Deny* and its session rules, a
  question with its options, a plan approval. A dialog Canopy doesn't recognise keeps the terminal fallback. 6.3
  phone-act carries 7.2's answers and its `pnpm e1 checks` scenarios rather than building its own.
- **The accepted default "answers are typed as keys measured from the real `claude`"** is replaced by 7.2's answering
  ADR. A prompt is sent the way 7.2's opening trial decides: the machine's Enter is no longer used (T5-50, T5-55).
- **The Deferred row "the phone confirming a session's request" falls out.** Canopy's own asks, held messages and
  queued messages are items in Fly's queue, drawn by sprint 5.25's docked component, so the phone gets them with the
  rest.
- **The last reply comes from a hook,** as this brief's default says: `Stop`'s `last_assistant_message`, kept by
  5.19's per-turn records.

*Note, 2026-12-14 (sprint 7.1, shipped):* the note above holds as built. Fly's queue draws Canopy's asks, held
messages and queued messages with 5.25's `WaitingPanel`, and a session's card from the hooks' payloads. Its snapshot
(`fly()`, ADR 0013 noted) is what 6.3 carries. A semi-auto lead's *done* line, which 7.6 drew on its own out of
view, is a line in the feed and a ✓ on Fly's button.

## Accepted defaults (stated with veto at 6.1's opening; not yet vetoed)

- **The server lives in main**, apart from `CanopyApi`.
  - It serves the phone app's static files and a small JSON and WebSocket API.
  - Every remote action calls the same main-side function the window's call does, with the same checks. Nothing
    the phone sends is a path or a command line.
- **The pairing secret:**
  - The QR code expires after two minutes and works once.
  - The secret is kept hashed on the Mac, and a revoke takes effect on the next request.
  - Requests check the `Origin`; nothing is served on a port other than the one Settings shows.
- **Answers are typed as keys measured from the real `claude`** for each dialog kind. A dialog Canopy doesn't
  recognise gets no buttons, only the terminal fallback. Each kind gets a `pnpm e1 checks` scenario, so an upgrade
  that changes the keys fails loudly rather than answering wrongly.
- **The last reply's text comes only from a hook that carries it.** Canopy never reads transcripts, which no ADR
  names. If no hook carries it, the card says "see the terminal".
- **The terminal fallback keeps the PTY at the Mac's size.** The phone scrolls sideways and never resizes it.
- **One active control at a time isn't enforced.** Typing on the Mac and the phone together reaches the same PTY,
  as two keyboards would; the log shows which device sent what.
- **The phone app is a separate bundle** from the window, built by the same toolchain, and never gets `CanopyApi`.

## Pre-registered criteria

*Superseded 2026-12-19 by the [amendment's criteria](#pre-registered-criteria-of-the-amendment); kept as written.*

| Step | Criterion | Pass |
|---|---|---|
| 6.1 trial | Tailscale on the Mac and an iPhone; `tailscale serve` to a local test page | The page loads over HTTPS on cellular data, with Wi-Fi off |
| 6.1 trial | The same page added to the home screen on iOS | Opens standalone; a service worker registers |
| 6.1 | A light change on the Mac (the fake `claude`, then a real session) | On the phone within 2 s over the tailnet |
| 6.1 | A request without a device secret, with a revoked one, or from another `Origin` | Refused (401/403) on every endpoint, and nothing in the log acts |
| 6.1 | Phone control off in Settings | Nothing listens on the port |
| 6.2 trial | Web Push from the Mac to the home-screen app on iOS | Arrives with the phone locked; text is session and state only |
| 6.2 | A session turns *needs you* | Push on the phone within 10 s |
| 6.3 trial | The hooks for a permission prompt, an `AskUserQuestion` and a plan approval, with the real `claude` | Each carries its text and options, or the gap is written down |
| 6.3 | An answer from the phone (each recognised dialog kind) | The dialog closes with that choice, and the light leaves *needs you* within 3 s |
| 6.3 | An unrecognised dialog | No buttons; the terminal fallback shows it |
| 6.3 | A prompt sent from the phone; a session started and stopped | Each happens once, and each is in the *Remote actions* log with its device |
| 6.4 | Two Macs paired | One list on the phone; revoking on one Mac leaves the other working |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| Reaching Canopy without a VPN (an end-to-end encrypted relay, as Happy's) | A user asks who can't run a VPN, or the maintainer finds the VPN a real burden |
| Other people's Canopy: teammates watching or controlling each other's | A team asks for it |
| Face ID or a passkey before acting from the phone | A lost or shared phone becomes a real case, or a user asks |
| A native iOS or Android app | The web app's limits (push, background, input) cost the maintainer weekly |
| Push with the question's text, to decide from the lock screen | The maintainer opens the app only to read the question, most times |
| The phone confirming a session's request to Canopy (plans brief, decision 12) | 5.4 is in use and its confirms wait while the maintainer is away |
| Other VPNs documented and tested (WireGuard, Headscale, ZeroTier) | A user or contributor asks |
| Notifications on the Mac itself (sprint 1.3, already deferred) | Unchanged; 6.2's push may revive the question |

## Touchpoints (what the build must change on purpose, not drift from)

- **`CLAUDE.md`'s product rule** "Nothing leaves the user's machine" becomes decision 12's text (6.1). Its other
  rules hold unchanged: the window reads and writes only as ADRs 0013 and 0014 allow, and settings run only what ADR
  0015 names.
- **The design brief:** an amendment that phone control exists, off by default; *Inspiration* adds Happy and
  VibeTunnel.
- **A new ADR (6.1): phone control.**
  - The local server: bound to `127.0.0.1`, on its own port, off by default.
  - The network boundary: Tailscale Serve.
  - Pairing, device secrets and revocation; the API's shape.
  - How remote actions reuse main's checks.
  - The awake rule.
- **A new ADR or an amendment (6.2): push.** VAPID keys kept in app data (ADR 0008), what a push may contain.
- **ADR 0003 and the e1 harness (6.3):** the dialog kinds and the keys that answer them, each a `pnpm e1 checks`
  scenario.
- **ADR 0007:** the phone bundle is a second client outside the Electron window's sandbox. The ADR names it and
  states that the bundle never gets `CanopyApi`.
- **ADR 0015:** the phone settings (on or off, port, paired devices, push on or off, keep awake).
- **ADR 0008:** paired devices, push subscriptions and the *Remote actions* log in app data.
- **Testing:**
  - The phone app is tested with Playwright's WebKit in a mobile viewport against the hidden built app, with
    `CANOPY_USER_DATA_DIR` set as `pnpm e2e` does.
  - The real phone and Tailscale are manual checks.
  - Claude never runs Tailscale commands on the maintainer's machine without asking.

## Roadmap implications

*Superseded 2026-12-19 by the [amendment's sprints](#roadmap-implications-of-the-amendment); kept as written.*

A new **Phase 6 — Phone**, after Phase 5 in the queue (maintainer).

| Sprint | Ships |
|---|---|
| 6.1 phone-watch | The VPN trial; the server in main, off by default; QR pairing and revocation; the phone web app showing every session and its light, read-only; the indicator, the kill switch; the product rule changed; the ADR |
| 6.2 phone-push | Opt-in Web Push when a session needs the user, session and state only; keep awake |
| 6.3 phone-act | Cards with each dialog's options, answers typed as measured keys, prompts sent, sessions started and stopped, the terminal fallback, the *Remote actions* log; the dialogs' `pnpm e1 checks` scenarios |
| 6.4 phone-macs | Several paired Macs in one list on the phone |

**Done when:** the maintainer, away from the desk, learns from the phone that a session needs them and unblocks it
from the phone, on any of their Macs.

## Success measures (after two weeks of use, pre-registered)

- At least one session a day, on days the maintainer is away from the desk, is unblocked from the phone.
- No answer from the phone picks a choice other than the one tapped (the *Remote actions* log against the session).
- No request from an unpaired or revoked device succeeds.
- The maintainer doesn't reach for Claude Code's Remote Control or a screen-sharing app to check on sessions.

## Amendment of 2026-12-19

- **Produced by:** `/canopy:interview`, 2026-12-19, 4 rounds, after a review of this brief against what shipped
  since 2026-12-10.
- **New requirement** (maintainer): Canopy runs on two Macs, a work laptop and a home Mac mini, used one at a time.
  One phone drives either, including while the other is asleep or offline.
- **Next step:** `/canopy:sprint-plan 6.1 phone-watch` with this brief as seed, after the batch that runs today.

### What the review found

The brief predates Fly, leads, the batch modes and *Activity*. The notes of 2026-12-13 and 2026-12-14 carried Fly's
cards and answers in; the rest is here.

**Contradictions with Canopy as built:**

- **The terrain is out of date.** Canopy is past v0.5.0, and the hooks no longer only report one way: ADR 0026's
  answering hook is synchronous and main replies on it. There is still no network listener of any kind.
- **Decision 1 models the session list.** The window's place to drive sessions is now Fly: the inbox with each
  dialog's card (and a full-auto lead's proposal on it), the overview, the HUD, the feed, and Canopy's own session.
- **Three product rules say "in the window".** A dialog is answered only with "the exact request the user answered
  in the window" (ADR 0026); a session's request "acts only after the user confirms it in the window" (ADR 0021);
  a proposal is counted when the user answers it "from *Fly*" (ADR 0027). Each must be amended on purpose for the
  phone to do decision 1's work.
- **Decision 5 predates the batch modes.** One tap on a batch's start with *Full-auto* lets its lead merge its
  passed train into `main` with no further yes. The brief didn't say whether the phone may give it.
- **Decision 10 never releases the Mac.** Canopy's own session is always on (7.3), so "a session is running" always
  holds.
- **Decision 6's *Remote actions* log duplicates *Activity*.** ADR 0025 has a Window row for every act of the user,
  and T7-51's guard lists every channel the window sends main.
- **Decision 13 leaves the second Mac to the end.** With two Macs used one at a time, a phone that knows one Mac
  is of no use half the time, and 6.1's origin, pairing and push keys would be fixed in a one-Mac shape before 6.4.

**Missing pieces:**

- Canopy's own session, which reads every repo and asks to start sessions and batches in any of them.
- A lead's semi-auto *done* lines, a full-auto lead's proposals, and the shadow count they feed.
- Which of main's calls the phone gets, named one by one.
- Fly is driven by keys (`j`/`k`, the arrows, the HUD); a phone is driven by touch.
- iOS ends a home-screen app's sockets when it leaves the foreground: push is its only signal in the background, and
  it must reconnect and read a fresh snapshot each time it comes back.

**Terrain the two Macs add** (read 2026-12-19):

- **A home-screen web app belongs to the origin it was installed from.** Installed from one Mac, it opens from its
  service worker's cache while that Mac sleeps, and reaches the other Mac at that Mac's own origin (CORS, a second
  device secret).
- **A push subscription is bound to the server key it was made with** (VAPID). Two Macs pushing to one app need a
  subscription each (one service-worker scope per Mac, undocumented on iOS) or one shared key. A trial decides.
- **Tailscale Services** (GA February 2026) give one name to a service several hosts serve, with Tailscale picking
  the host. With two Macs whose state differs, the phone couldn't choose which Mac it reaches. Not used.
- **iOS runs one VPN at a time.** A phone on Tailscale can't also be on WireGuard: if a Mac can't join the tailnet,
  it is reached through another Mac on it, or every Mac moves to the one VPN.
- **Plain WireGuard has no certificate.** Web Push, the service worker and the offline app need HTTPS with a
  certificate iOS trusts. Tailscale Serve gives one; over WireGuard alone the phone would have to trust one Canopy
  makes, installed as a profile.
- **A work laptop may not be able to join a personal tailnet**: device management, a corporate VPN, or a company
  tailnet (one at a time). The maintainer had WireGuard working between the two Macs before.
- **Nothing over a VPN wakes a sleeping Mac**, and a laptop with its lid closed on battery sleeps whatever an app
  asks.

### Decisions

- **A1. The phone is Fly's** (amends decision 1). Its home is Fly's inbox: each card as Fly draws it, a lead's
  proposal and *done* lines included, laid out for touch, with the feed's latest lines. Every paired Mac's sessions
  show in one list, grouped by Mac, then repo. Plans, Activity and Usage come in 6.5 (A8).
- **A2. Two Macs from 6.1; one app any Mac serves** (amends decisions 7, 9 and 13; maintainer). Every Canopy serves
  the same phone app. Installed from either Mac, it keeps each paired Mac's address and device secret, opens from its
  cache when its own Mac sleeps, and reaches each Mac directly. The app and each Mac speak a versioned protocol, and a
  Mac whose Canopy speaks another version shows as such. 6.4 phone-macs folds into 6.1.
- **A3. An asleep or unreachable Mac shows its last snapshot, greyed and read-only** (maintainer), with "unreachable
  since <time>". **The phone keeps everything Fly showed** (maintainer): replies and waiting questions too, so they
  can be read while the Mac sleeps. Accepted trade-off: a revoke or the kill switch stops new data but can't erase
  the phone's copy; the phone's *Forget this Mac* does, and nothing else does.
- **A4. Reach: Tailscale first, WireGuard tried too** (amends decision 2; maintainer). 6.1's opening trial puts the
  Mac mini on the tailnet, and tries the work laptop there. If it can't join, the trial tries WireGuard, which the
  maintainer had working between the two Macs: the Mac mini passing the phone through to the laptop over WireGuard,
  or WireGuard throughout with a certificate the phone trusts. Phase 6 ships for the Mac mini either way. Only the
  paths the trial passes are documented.
- **A5. The phone acts as the window does** (amends decision 5 and the product rules; maintainer). The user's
  choice on the phone is the user's: it answers a dialog through ADR 0026's calls and race rule; it confirms or
  declines Canopy's asks (`start_session(s)`, `remove_worktree(s)`, `end_session(s)`, `adopt`); it delivers or
  declines held messages and messages queued on a reopen; and it confirms a batch's start in any mode, *Full-auto*
  included. One tap each: pairing, the VPN and the phone's own lock are the gate, as decision 5 has it, since a
  prompt sent from the phone already reaches as far. An answer on a card that carries a proposal is counted in
  `shadow.json` as one from Fly is.
- **A6. The terminal fallback is read-only** (amends decision 8; maintainer). A session's terminal is streamed to
  the phone at the Mac's size, with no keys. A dialog Fly can't answer (a subagent's, the folder-trust prompt, an
  unknown screen) waits for the Mac. Typing is deferred.
- **A7. The phone's actions are *Activity*'s Window rows** (amends decision 6). Each names the device it came from,
  in the same row the window's act writes, and T7-51's list of channels gains the phone's. No second log.
- **A8. Canopy's own session is a pinned chat on the phone** (maintainer): first in the list, its last reply and a
  prompt box, so "start the next batch in canopy" and then its ask's *Confirm* is the phone's way to start work.
  Plans (read, and *Start* through the same confirm), Activity (a day at a time, read-only) and Usage show too
  (maintainer), in 6.5.
- **A9. The Mac stays awake while a turn runs or a card waits** (amends decision 10; maintainer), with phone control
  on: system sleep only, the display may sleep. A card waiting is when the phone matters most. Settings says that a
  laptop with its lid closed on battery sleeps regardless.
- **A10. What sends a push** (amends decision 11; maintainer): a dialog that needs the user, an ask to confirm (a
  session's ask, a held message, a batch's start, a lead's merge question), and a batch's events (a train merged or
  its gate failed, a batch ended). A turn that ended sends none. **Each Mac picks what its pushes name** (maintainer):
  *session and state* (the default) or *Mac and state only*, for a Mac whose repos are work's.
- **A11. Order** (amends decision 13 and the [projects brief](projects-design-brief.md)'s decision 8; maintainer):
  Phase 6 runs before Phase 8, after the batch that runs today. 6.1 phone-watch, 6.2 phone-push, 6.3 phone-act,
  6.5 phone-views.

### Accepted defaults (stated with veto 2026-12-19; not vetoed)

- **The phone's calls are a named list**, a subset of Fly's own and the asks' calls, each going to the same main-side
  function the window's does, with its checks. The phone app never gets `CanopyApi`; a client of the same shape for
  that list lets it mount Fly's components.
- **Push with two Macs** is settled by 6.2's trial: one subscription per Mac first; if iOS refuses, the first Mac's
  push key passes to the second at pairing, through the phone.
- **A Mac's reachability** is a heartbeat on the phone's socket; the app reconnects and reads a fresh snapshot when
  it comes to the foreground and when a Mac answers again.
- The brief's other defaults hold: the server in main bound to `127.0.0.1`, off by default; the QR code's two
  minutes and one use; secrets hashed on the Mac; the `Origin` check; the last reply only from a hook.

### Pre-registered criteria of the amendment

These replace the table above. A failed criterion triggers diagnosis and a discussion with the maintainer, not
automatic abandonment.

| Step | Criterion | Pass |
|---|---|---|
| 6.1 trial | The Mac mini on Tailscale, the phone on Tailscale, `tailscale serve` to a test page | Loads over HTTPS on cellular with Wi-Fi off, no certificate warning, with one VPN on the phone |
| 6.1 trial | The work laptop the same way; if it can't join, each WireGuard path of A4 | One path loads the laptop's page as above, or why none does is written down and Phase 6 goes on with the Mac mini |
| 6.1 trial | The test app added to the home screen from one Mac, that Mac then asleep | Opens from its cache within 3 s, and reaches the other Mac's page |
| 6.1 | A light change on either Mac (the fake `claude`, then a real session) | On the phone within 2 s |
| 6.1 | A Mac put to sleep, then woken | Greyed with *unreachable since* within 15 s; live again within 5 s of answering |
| 6.1 | A request without a device secret, with a revoked one, with the other Mac's, or from another `Origin` | Refused (401/403) on every endpoint, and nothing acts |
| 6.1 | Phone control off in Settings | Nothing listens on the port |
| 6.2 trial | Web Push from both Macs to the one home-screen app | Each arrives with the phone locked; which of the two key schemes worked is written down |
| 6.2 | A session turns *needs you*; an ask waits; a train merges | A push within 10 s each; a *Mac and state only* Mac's push names no repo or session |
| 6.2 | Phone control on, a card waiting, the display asleep, on the Mac mini for an hour | No system sleep; with nothing running or waiting, Canopy holds no sleep assertion |
| 6.3 | An answer from the phone to each dialog kind Fly answers | The dialog closes with that choice and the light leaves *needs you* within 3 s; one Window row names the device |
| 6.3 | An ask confirmed, a held message delivered, a batch started in each mode, from the phone | Each happens once, as from the window, with its Window row |
| 6.3 | A full-auto worker's card answered from the phone | Counted in `shadow.json` as an answer from Fly is |
| 6.3 | A dialog Fly doesn't answer | No buttons; the read-only terminal shows it, and no key reaches the PTY from the phone |
| 6.5 | Plans' *Start* from the phone | The same ask the window's *Start* makes, waiting for its *Confirm* |
| 6.5 | Revoking the phone on one Mac | The other Mac keeps working |

### Deferred pile of the amendment

| Item | Trigger |
|---|---|
| Typing into a session's terminal from the phone (a key pad, or a full keyboard) | A dialog Fly can't answer blocks a session while the maintainer is away, twice in a week |
| Waking a sleeping Mac from the phone | The Mac mini is found asleep with a card waiting, after A9 shipped |
| Handing a session from one Mac to the other | The maintainer asks for it |
| The phone reading a session's files, changes or diffs | The maintainer wants to review a branch from the phone |
| Headscale, ZeroTier and other VPNs beyond A4's | A user or contributor asks (the brief's row, narrowed: WireGuard moved to A4) |
| Face ID or a passkey before an act, a batch's auto modes first | Unchanged: a lost or shared phone becomes a real case, or a user asks |
| A relay with no VPN | Unchanged; A4's trial finding no path to the work laptop is a reason to discuss it |

### Touchpoints of the amendment

What the build must change on purpose, besides the brief's own list:

- **`CLAUDE.md`'s product rules** (6.1 and 6.3): "Nothing leaves the user's machine" as decision 12 says, now beside
  the `gh` and `glab` calls it has gained; "answered in the window" (ADR 0026's rule), "confirms it in the window"
  (the session API's) and the asks' rule each name a paired phone; push (6.2) names Apple's or Google's service.
- **ADR 0026** (6.3): the phone's answer goes through `flyAnswer` and `flySendPrompt`'s checks and race rule.
- **ADR 0027** (6.3): a phone's answer counts as one from Fly.
- **ADR 0025 and T7-51's channel list** (6.3): a Window row names its device.
- **ADR 0021** (6.3): an ask's *Confirm* may come from a paired phone. Its *Revisit* line, a session reaching Canopy
  from another machine, is unchanged: sessions still reach only their own Mac.
- **ADR 0013** (6.1): the phone reads only what Fly, Plans, Activity and Usage already show.
- **ADRs 0007, 0008 and 0015**, as the brief says, plus the per-Mac push detail (A10) and the phone's snapshot
  (A3), which lives on the phone, never in a Mac's app data.
- **The projects brief's decision 8:** Phase 8 runs after Phase 6.

### Roadmap implications of the amendment

| Sprint | Ships |
|---|---|
| 6.1 phone-watch | The reach trial on both Macs (A4); the server in main, off by default; QR pairing and revocation per Mac; the one app any Mac serves, holding every Mac (A2); Fly's inbox and Canopy's chat read-only; an asleep Mac's greyed snapshot (A3); the indicator and kill switch; the product rule; the ADR |
| 6.2 phone-push | The two-Mac push trial; pushes for A10's events with the per-Mac detail; keep awake (A9) |
| 6.3 phone-act | Answers, prompts and Canopy's chat through Fly's calls; asks, held and queued messages and batch starts confirmed (A5); the read-only terminal (A6); *Activity*'s rows with the device (A7) |
| 6.4 phone-macs | ✖ folded into 6.1 (A2) |
| 6.5 phone-views | Plans with *Start*, Activity and Usage on the phone (A8) |

**Done when:** the maintainer, away from the desk, learns from the phone that a session needs them and unblocks it
from the phone, on either Mac, while the other is asleep.

**Success measures** (after two weeks of use): the brief's four hold, read on both Macs, and the phone never shows a
Mac as live while it is unreachable.
