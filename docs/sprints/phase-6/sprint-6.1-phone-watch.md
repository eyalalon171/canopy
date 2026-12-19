---
sprint: "6.1"
phase: 6
title: Phone watch — every session on both Macs, read-only, on the phone
status: planned
planned: 2026-12-19
opened:
closed:
branch: sprint-6.1-phone-watch
base:
depends_on: []
touches:
  - src/main/phone/server.ts
  - src/main/phone/server.test.ts
  - src/main/phone/pairing.ts
  - src/main/phone/pairing.test.ts
  - src/main/phone/devices.ts
  - src/main/phone/devices.test.ts
  - src/main/phone/calls.ts
  - src/main/phone/calls.test.ts
  - src/main/phone/ipc.ts
  - src/shared/phone.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/main/index.ts
  - src/main/settings-store.ts
  - src/main/app-data.ts
  - src/main/activity/window-actions.ts
  - src/main/activity/window-actions.test.ts
  - src/phone/index.html
  - src/phone/main.tsx
  - src/phone/App.tsx
  - src/phone/client.ts
  - src/phone/client.test.ts
  - src/phone/macs.ts
  - src/phone/macs.test.ts
  - src/phone/sw.ts
  - src/phone/manifest.webmanifest
  - src/phone/styles.css
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/PhoneSettings.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - electron.vite.config.ts
  - electron-builder.yml
  - package.json
  - playwright.config.ts
  - e2e/app.ts
  - e2e/phone.spec.ts
  - docs/adr/0028-phone-control.md
  - docs/adr/README.md
  - docs/adr/0007-app-structure-and-security-baseline.md
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/0013-what-the-window-may-read.md
  - docs/adr/0015-settings.md
  - docs/research/briefs/canopy-design-brief.md
  - docs/research/briefs/phone-design-brief.md
  - CLAUDE.md
  - README.md
  - docs/guide.md
issues: []
---

# Sprint 6.1 — Phone watch: every session on both Macs, read-only, on the phone

- **Phase:** 6 — Phone
- **Artifact:** phone control in Canopy, off by default. It's a server in main bound to `127.0.0.1`. Each Mac pairs
  the phone by QR code and can revoke it. A home-screen web app that any paired Mac serves shows Fly's inbox, every
  session's light, and Canopy's own session on every paired Mac, read-only. A Mac that sleeps shows its last
  snapshot, greyed. The window shows an indicator and a kill switch. Built on ADR 0028, after a reach trial on both
  Macs.
- **Goal:** away from the desk, the maintainer sees on the phone what waits on either Mac, while the other sleeps.
- **Seed:** the [phone brief](../../research/briefs/phone-design-brief.md), *Amendment of 2026-12-19* (A1 to A4,
  A7 and A8's read side; its criteria for 6.1).

## Plan

**The opening trials.** The build waits on their verdict (P4). Claude runs no Tailscale or WireGuard command on the
maintainer's machines: each step that installs or configures one is the maintainer's, from text Claude writes. The
trial pages live in the scratchpad and are never merged.

- [ ] **P1 Reach, Mac mini.** The maintainer runs Tailscale on the Mac mini and the phone, with HTTPS certificates on
  for the tailnet, and `tailscale serve` pointing at a test page on a local port. **Pass** (brief): the page loads over
  HTTPS on cellular with Wi-Fi off, with no certificate warning and only one VPN on the phone. The Log records the
  Tailscale version, the command, and the name that goes into the public certificate logs.
- [ ] **P2 Reach, work laptop.** The same as P1. If the laptop can't join the tailnet, each WireGuard path of A4 is
  tried in turn:
  - (a) the phone on Tailscale to the Mac mini, and the Mac mini through to the laptop over WireGuard. This is
    `tailscale serve` on the Mac mini proxying to the laptop's WireGuard address, or the Mac mini as a subnet router.
  - (b) WireGuard throughout, with a certificate the phone trusts.

  **Pass:** one path loads the laptop's page as in P1. Otherwise the Log says why none does, and 6.1 goes on for the
  Mac mini alone.
- [ ] **P3 The one app.** A test app (a manifest, a service worker caching its shell, one `fetch` and one WebSocket
  to each Mac, with CORS from the other Mac's origin) is added to the home screen from one Mac. **Pass** (brief):
  with that Mac asleep, the app opens from its cache within 3 s and reaches the other Mac. The same trial settles how
  a home-screen app pairs, since iOS keeps its storage apart from Safari's. The candidates are:
  - (a) the app scanning a QR code with the camera;
  - (b) a short code typed into the app;
  - (c) for the first Mac only, a one-time code carried in the manifest's `start_url`.

  The Log records which work. P8 builds the simplest that works for both Macs.
- [ ] **P4 The verdict.** The Log records P1 to P3 against their pass rules, which path each Mac uses, and the
  pairing flow. A failed rule is diagnosed and discussed with the maintainer before P5. The rule is never refitted.
- [ ] **P5 The look, a spike.** Three or four variants of the phone's home, at a 390 × 844 view, dark (`CLAUDE.md`,
  spikes): one list grouped by Mac and then repo, Canopy's chat pinned, Fly's inbox cards (read-only), and an asleep
  Mac greyed with *unreachable since*. They go on a static page with a switcher, published as a private artifact. The
  maintainer picks one, and the pick goes in the Log.

**The build.**

- [ ] **P6 ADR 0028, phone control.** It records:
  - the server in main, bound to `127.0.0.1` on its own port, off by default;
  - the network boundary: Tailscale Serve, plus P4's WireGuard path if any;
  - pairing, device secrets and revocation;
  - the versioned protocol and the phone's list of calls (A2, the brief's defaults): each list entry names the
    main-side function it calls, and 6.1's entries only read;
  - the `Origin` rule: the Mac's own origin and each paired device's app origin, recorded at pairing;
  - the snapshot kept on the phone (A3).

  It is indexed in `docs/adr/README.md`.
- [ ] **P7 *Settings → Phone*.**
  - *Phone control* is off by default, with the port (a fixed default, editable).
  - The exact `tailscale serve` command for that port, to copy. Canopy runs no new command (maintainer, 2026-12-19).
  - Whether the Mac's tailnet address answers.
  - The paired phones, each with *Revoke*.

  With phone control off, nothing listens on the port (brief's criterion). ADR 0015 is amended.
- [ ] **P8 Pairing.**
  - A QR code (and P3's other form, if one was picked) that works once and expires after two minutes.
  - Each phone's device secret, kept hashed in app data. ADR 0008 is amended (a `phone/` file, 0600).
  - A revoke takes effect on the next request.
  - Pairing the second Mac from the app the first Mac served adds that Mac to the same list.
  - Pairing, a revoke and the kill switch each write an *Activity* Window row (A7), with T7-51's list of channels
    updated.
- [ ] **P9 The server.** It serves the phone bundle's files, a JSON snapshot and a WebSocket of changes. It refuses
  (401 or 403, and nothing acts) a request with no device secret, a revoked one, the other Mac's, or a disallowed
  `Origin`, on every endpoint (brief's criterion). It answers only the reads in the call list: Fly's queue, feed,
  running lines and lights, and Canopy's session's last reply. Each goes through the same main-side function the
  window's call does (ADR 0013: nothing the window doesn't show).
- [ ] **P10 The phone app**, `src/phone/` (maintainer, 2026-12-19).
  - A build of its own in the same toolchain. It shares `src/shared/` and Fly's pure view logic, and has touch
    components of its own.
  - It never gets `CanopyApi` (ADR 0007 amended: a second client outside the window's sandbox).
  - It shows P5's pick:
    - every paired Mac's sessions with their light, label, branch, context and age;
    - Fly's inbox cards with what each waits on (no buttons until 6.3);
    - Canopy's session's last reply;
    - the feed's latest lines.
  - A light change on either Mac reaches the phone within 2 s (brief's criterion).
- [ ] **P11 An asleep Mac.**
  - Within 15 s of a Mac's last answer, the phone greys its list with *unreachable since <time>*, read-only. It is live
    again within 5 s of answering.
  - The app reconnects and reads a fresh snapshot whenever it comes to the foreground.
  - The snapshot keeps everything Fly showed (A3), on the phone only. *Forget this Mac* erases it.
- [ ] **P12 The window.**
  - An indicator in the sidebar while a phone is connected.
  - One click that disconnects every phone (the kill switch).
  - Both show together with *Settings → Phone*'s list of paired phones.
- [ ] **P13 The rules and docs.**
  - `CLAUDE.md`'s product rule becomes decision 12's text, beside the calls it has gained since (the brief's
    touchpoints). A rule says the phone reads only what Fly shows, until 6.3.
  - The design brief gains an amendment that phone control exists, off by default; its *Inspiration* adds Happy and
    VibeTunnel.
  - The README and guide get a *Phone* section with P4's paths.

## Testing

### Automated tests
- [ ] `pnpm check` passes, then `pnpm ci:report` on the PR's head
- [ ] `pnpm dist` and `pnpm e2e:packaged` pass: the phone bundle is packaging (`docs/workflow.md`, *Every skill*)
- [ ] Unit tests:
  - the server's refusals: no secret, a revoked one, the other Mac's, a wrong `Origin`, an expired or reused QR code.
    Each is a 401 or 403 with no call made;
  - nothing listening while phone control is off;
  - the call list refusing any name it doesn't hold;
  - the hashed store;
  - the phone's `macs.ts` (reachable, greyed, forgotten).
- [ ] A test of each phone read that crosses main and the client both ways (`CLAUDE.md`: a value that crosses gets a
  test that crosses it)
- [ ] `e2e/phone.spec.ts`, with Playwright's WebKit at a 390 × 844 view, against two hidden built Canopys on two
  ports with their own `CANOPY_USER_DATA_DIR`s:
  - pairing both;
  - one list grouped by Mac;
  - a fake `claude`'s light reaching the phone within 2 s;
  - quitting one Canopy greys its Mac within 15 s, and starting it again brings it back within 5 s;
  - a revoke on one Mac leaves the other working;
  - every endpoint refusing an unpaired client.

  Each test stays within its 8 s budget, or the Log says why it can't.
- [ ] The T7-51 guard test drives the new Window rows
- [ ] `out/` holds the license notice of any library the phone bundle takes in (a QR encoder or decoder), as a
  `/*! @license` comment

### Manual verification

A watched walk (`/canopy:sprint-close`, step 5) on the real phone and both Macs:
- [ ] Phone control off: nothing listens. Then on: Settings shows the command, and the address answers
- [ ] Both Macs paired from one home-screen app: one list, grouped by Mac
- [ ] A real session on each Mac turns *needs you*: its card shows on the phone within 2 s, on cellular with Wi-Fi
  off
- [ ] The laptop's lid closed: the phone greys it with *unreachable since*, and the Mac mini stays live. The lid
  opened: the laptop is back within 5 s of answering
- [ ] The app opened while the Mac it was installed from sleeps: it opens from its cache within 3 s and shows the
  other Mac live
- [ ] A revoke on one Mac: the phone loses that Mac at once, the other keeps working. The kill switch disconnects
  the phone, and the indicator goes
- [ ] *Forget this Mac* removes its greyed snapshot

## Parallel work

- **8.1 words and 8.2 create** (planned) come after Phase 6. 8.1 touches `src/renderer/src/`, `src/shared/api.ts`,
  `src/main/index.ts` and `e2e/`, as 6.1 does. The order keeps them apart, and 8.1 sweeps the phone's text later.
- In a batch, the files every branch adds to (`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`,
  `styles.css`, `e2e/app.ts`) follow `docs/workflow.md`'s *Every skill*.

## Open questions

- **The QR library.** Encoding one in main and decoding one in the phone (if P3 picks the camera) adds dependencies.
  Their licenses must be MIT, Apache-2.0, BSD or ISC, and each new dependency is named in ADR 0028. Settled once P3
  says whether a decoder is needed at all.
- **The default port.** A fixed number, picked at the opening clear of the ports `pnpm dev` and the e2e tests use.
- **WireGuard's certificate** (P2 (b)): if that is the path, how Canopy makes and rotates the certificate the phone
  trusts goes in ADR 0028, and may move to a sprint of its own if it is large.

## Log

- 2026-12-19 — planned; seed: the phone brief's *Amendment of 2026-12-19*

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
- **Retro:**
- **Deferred:**
- **Deviations:**
  ```yaml
  - action:
    target:
    change:
    rationale:
  ```
- **Next hint:**
