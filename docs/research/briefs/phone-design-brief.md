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

1. **The phone does everything the window's session list does** (maintainer):
   - sees each session's light, label, branch, context and age;
   - reads what a waiting session asks: the permission request or question with its options, or the last reply;
   - answers prompts and questions;
   - sends a prompt into a session;
   - starts and stops sessions.
2. **Reach: anywhere, over the user's own VPN.** Tailscale Serve is the supported, documented path. Canopy listens
   only on `127.0.0.1`, and Tailscale gives it an HTTPS address inside the user's tailnet. Canopy runs no relay and
   nothing on the public internet; other VPNs aren't excluded, but only Tailscale is documented and tested.
3. **The user's own Macs only.** One person, several machines. Other people's Canopy, and teammates controlling
   yours, are deferred.
4. **Pairing is a QR code per Mac, revocable.**
   - Canopy's Settings shows a one-time QR code, and the phone keeps a device secret for that Mac.
   - Each Mac lists its paired phones and revokes any of them.
   - The VPN is a second fence, not the only one: every request without a valid device secret is refused.
5. **One tap for every action** (maintainer). Pairing, the VPN and the phone's own lock are the gate; no extra Face ID
   or passkey per action. Accepted trade-off: an unlocked, stolen phone can act on every paired Mac until it's
   revoked (decision 7's kill switch, or revoking it per Mac).
6. **In the window** (accepted as recommended):
   - Phone control is **off** until turned on in Settings.
   - A visible indicator shows while a phone is connected.
   - A *Remote actions* log lists everything done from a phone: what, which session, which device, when.
   - One click disconnects every phone.
7. **The phone app is a web app each Canopy serves** (a PWA, added to the home screen): no App Store, no signing,
   React and TypeScript as the window, iPhone and Android alike.
8. **The phone shows cards, with a terminal as the fallback.**
   - A session's card is built from hooks: the request or question with its options as buttons, and a text box to
     send a prompt.
   - A live terminal view of the session covers what the cards don't: an unknown dialog, reading back.
9. **One list of every paired Mac's sessions**, grouped by Mac, then repo. Pairing a second Mac adds it to the same
   app; each Mac keeps its own pairing and revocation.
10. **The Mac stays awake** while phone control is on and a session is running, and is released otherwise. Settings
    says so. macOS won't let an app keep a Mac awake with its lid closed on battery; that's documented, not fought.
11. **Push notifications, opt-in.**
    - Web Push from each Mac, off by default.
    - Turning push on says what leaves the machine.
    - A push names the session and its state ("canopy · fix tests — needs you"). It never carries a command, a file
      or the question's text.
12. **The product rule changes** (maintainer): "Nothing leaves the user's own devices. Phone control (off by default)
    reaches Canopy only over the user's own VPN; opt-in push passes Apple's or Google's push service, encrypted, with
    session and state only."
13. **Order:**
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
