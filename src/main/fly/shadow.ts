/**
 * Shadow proposals and their count (sprint 7.4, P5 and P6; ADR 0027). In a full-auto batch, a dialog of a worker on
 * one of the batch's branches that passes its adapter's screen (P4) reaches the lead as one notice from *the Canopy
 * app*; the lead answers with `propose`, a choice the card offers and a reason, or `pass`. A proposal shows on the card
 * and answers nothing: the user still answers, and the session gets no reply until they do. When the user answers from
 * *Fly*, the two are compared and counted per repo in `shadow.json`; a dialog answered in the terminal, and a `pass`,
 * are counted apart. A proposal on a request outside the limit, which the lead was never sent, is refused and counted
 * *outside*.
 *
 * Held in memory per waiting request, keyed as `FlyAnswers` keys its hooks; only the count is kept on disk, with no
 * text from the request, the user or the lead.
 */
import type { SessionState } from '../../shared/api';
import { isFlyChoice, isPlainText, type FlyChoice } from '../../shared/fly';
import {
  choiceCode,
  choiceWords,
  isShadowFile,
  PROPOSE_REASON_MAX,
  sameChoice,
  SHADOW_KEEP,
  SHADOW_VERSION,
  shadowView,
  type FlyLead,
  type ShadowFile,
  type ShadowOutcome,
  type ShadowRecord,
  type ShadowView,
} from '../../shared/shadow';
import type { AgentRequest } from '../agents';
import { VersionedFile } from '../json-file';
import { kindWords, noticeText, type ShadowWorker } from './notice';

export type { ShadowWorker } from './notice';
export { noticeText } from './notice';

export interface FlyShadowDeps {
  /** The session as a worker of a full-auto batch, or undefined when its dialogs stay the user's alone. */
  readonly worker: (sessionId: string) => ShadowWorker | undefined;
  /** Whether `caller` is the running lead of a full-auto batch. */
  readonly fullAutoLead: (caller: string) => boolean;
  /** A notice from *the Canopy app* to the lead. */
  readonly notify: (sessionId: string, text: string) => Promise<void>;
  /** The session's state now (the race rule). */
  readonly state: (sessionId: string) => SessionState | undefined;
  /** The request the session's *needs you* card shows now, if any (the race rule). */
  readonly cardRequest: (sessionId: string) => string | undefined;
  /** What *Fly* shows changed: a proposal, a pass, a count. */
  readonly changed: () => void;
  /** A line for the user on the repo's log: a proposal refused as outside the limit (P6). */
  readonly log: (repoPath: string, text: string) => void;
  /** `shadow.json`, in Canopy's data folder. */
  readonly file: string;
  readonly now?: () => number;
}

interface Pending {
  readonly id: string;
  readonly sessionId: string;
  readonly worker: ShadowWorker;
  readonly request: AgentRequest;
  /** Undefined inside the limit; why, outside it. */
  readonly outside?: string;
  decided?: { readonly choice: FlyChoice; readonly reason: string } | 'pass';
}

export type ProposeAnswer =
  | { readonly kind: 'ok'; readonly value: unknown }
  | { readonly kind: 'error'; readonly message: string };

function toolOf(request: AgentRequest): string {
  const dialog = request.dialog;
  if (dialog.kind === 'permission') return dialog.tool;
  return dialog.kind === 'question' ? 'AskUserQuestion' : 'ExitPlanMode';
}

export class FlyShadow {
  readonly #pending = new Map<string, Pending>();
  readonly #file: VersionedFile<ShadowFile>;
  #repos: Record<string, ShadowRecord[]> = {};
  #next = 1;
  #warning: string | undefined;
  readonly #now: () => number;

  readonly #deps: FlyShadowDeps;

  constructor(deps: FlyShadowDeps) {
    this.#deps = deps;
    this.#file = new VersionedFile(deps.file, SHADOW_VERSION, isShadowFile);
    this.#now = deps.now ?? Date.now;
  }

  /** Why the count won't be kept on disk, for the user. */
  get warning(): string | undefined {
    return this.#warning;
  }

  /** Reads `shadow.json`. Call it once, before any session starts. */
  async load(): Promise<void> {
    const loaded = await this.#file.read();
    if (loaded.kind === 'ok') {
      this.#repos = Object.fromEntries(
        Object.entries(loaded.data.repos).map(([repo, list]) => [repo, [...list]]),
      );
    } else if (loaded.kind === 'unreadable' || loaded.kind === 'newer') {
      this.#warning = `${this.#file.name} can't be written; the shadow count won't be kept.`;
    }
  }

  /** Each repo's count, as the window shows it. */
  views(): Record<string, ShadowView> {
    const now = this.#now();
    return Object.fromEntries(
      Object.entries(this.#repos).map(([repo, list]) => [repo, shadowView(list, now)]),
    );
  }

  #key(sessionId: string, request: string): string {
    return `${sessionId}\n${request}`;
  }

  #count(entry: Pending, outcome: ShadowOutcome, answered?: FlyChoice): void {
    const dialog = entry.request.dialog;
    const decided = entry.decided;
    const record: ShadowRecord = {
      at: this.#now(),
      kind: dialog.kind,
      tool: toolOf(entry.request),
      ...(decided === undefined || decided === 'pass'
        ? {}
        : { proposed: choiceCode(decided.choice, dialog) }),
      ...(answered === undefined ? {} : { answered: choiceCode(answered, dialog) }),
      outcome,
    };
    const list = [...(this.#repos[entry.worker.repoPath] ?? []), record].slice(-SHADOW_KEEP);
    this.#repos[entry.worker.repoPath] = list;
    void this.#file
      .write({ version: SHADOW_VERSION, repos: this.#repos })
      .catch((error: unknown) => {
        console.error('Canopy: could not save shadow.json:', error);
      });
    this.#deps.changed();
  }

  /** An answering hook of `sessionId` waits (P5): a full-auto worker's dialog inside the limit goes to its lead. */
  waiting(sessionId: string, request: AgentRequest): void {
    const worker = this.#deps.worker(sessionId);
    if (worker === undefined) return;
    const key = this.#key(sessionId, request.key);
    if (this.#pending.has(key)) return;
    const screen = request.screen?.(worker.folder) ?? {
      inside: false,
      reason: 'its agent has no screen',
    };
    const entry: Pending = {
      id: `r${String(this.#next++)}`,
      sessionId,
      worker,
      request,
      ...(screen.inside ? {} : { outside: screen.reason }),
    };
    this.#pending.set(key, entry);
    if (screen.inside) {
      void this.#deps
        .notify(worker.lead.id, noticeText(entry.id, worker, request))
        .catch((error: unknown) => {
          console.error('Canopy: a notice to the lead failed:', error);
        });
    }
    this.#deps.changed();
  }

  /** What the card shows about the lead, while its hook waits. */
  lead(sessionId: string, request: string | undefined): FlyLead | undefined {
    if (request === undefined) return undefined;
    const entry = this.#pending.get(this.#key(sessionId, request));
    if (entry === undefined) return undefined;
    if (entry.outside !== undefined) return { kind: 'outside', reason: entry.outside };
    const lead = entry.worker.lead.name;
    if (entry.decided === undefined) return { kind: 'waiting', lead };
    if (entry.decided === 'pass') return { kind: 'passed', lead };
    return { kind: 'proposed', lead, choice: entry.decided.choice, reason: entry.decided.reason };
  }

  /** The user answered the card from *Fly* (P6): compared with the lead's proposal and counted. */
  answered(sessionId: string, request: string, choice: FlyChoice): void {
    const key = this.#key(sessionId, request);
    const entry = this.#pending.get(key);
    if (entry === undefined) return;
    this.#pending.delete(key);
    const decided = entry.decided;
    // A notice the lead hadn't answered by then counts as no proposal.
    if (decided === undefined) {
      this.#deps.changed();
      return;
    }
    if (decided === 'pass') {
      this.#count(entry, 'passed', choice);
      return;
    }
    this.#count(
      entry,
      sameChoice(decided.choice, choice, entry.request.dialog) ? 'matched' : 'overridden',
      choice,
    );
  }

  /** The hook closed with no answer from *Fly* (P6): answered in the terminal, or gone. */
  closed(sessionId: string, request: string): void {
    const key = this.#key(sessionId, request);
    const entry = this.#pending.get(key);
    if (entry === undefined) return;
    this.#pending.delete(key);
    if (entry.decided === undefined) {
      this.#deps.changed();
      return;
    }
    this.#count(entry, entry.decided === 'pass' ? 'passed' : 'terminal');
  }

  /** The lead's `propose` (P5): refused with why, or shown on the card. */
  propose(caller: string, args: Readonly<Record<string, unknown>>): ProposeAnswer {
    const refuse = (message: string): ProposeAnswer => ({ kind: 'error', message });
    if (!this.#deps.fullAutoLead(caller)) {
      return refuse('Only the running lead of a full-auto batch proposes answers.');
    }
    const id = args['request'];
    if (typeof id !== 'string') return refuse('Name the dialog: `request`, as its notice gave it.');
    const entry = [...this.#pending.values()].find((p) => p.id === id);
    if (entry === undefined) {
      return refuse(`No dialog waits as "${id}": it was answered, or its session moved on.`);
    }
    if (entry.worker.lead.id !== caller) return refuse('That dialog isn’t one of your batch’s.');
    if (entry.outside !== undefined) {
      // Never sent to the lead: counted, and logged with the request (P6).
      this.#count(entry, 'outside');
      this.#deps.log(
        entry.worker.repoPath,
        `The lead proposed on ${entry.worker.name}'s ${kindWords(entry.request)}, outside its limit (${entry.outside}), which it was never sent: refused.`,
      );
      return refuse(
        `That request is outside your limit (${entry.outside}): it was never sent to you, and it is the user's alone.`,
      );
    }
    if (entry.decided !== undefined) return refuse('You answered on this dialog already.');
    // The race rule (ADR 0026).
    if (this.#deps.state(entry.sessionId) !== 'needs_you') {
      return refuse('The session isn’t waiting on this any more.');
    }
    if (this.#deps.cardRequest(entry.sessionId) !== entry.request.key) {
      return refuse('A different request waits now.');
    }
    if (args['pass'] === true) {
      if (args['choice'] !== undefined) return refuse('Send a `choice` or `pass`, not both.');
      entry.decided = 'pass';
      this.#deps.changed();
      return {
        kind: 'ok',
        value: { passed: true, note: 'The card says you left it to the user.' },
      };
    }
    const choice = args['choice'];
    if (!isFlyChoice(choice) || entry.request.reply(choice) === undefined) {
      return refuse('That isn’t a choice this card offers: send one its notice listed, or `pass`.');
    }
    if (
      choice.kind === 'keep-planning' ||
      (choice.kind === 'answers' && choice.answers.some((a) => (a.typed ?? '').trim() !== ''))
    ) {
      return refuse('A proposal picks what the card offers; typed text is the user’s alone.');
    }
    const reason = args['reason'];
    if (
      typeof reason !== 'string' ||
      reason.trim() === '' ||
      Array.from(reason).length > PROPOSE_REASON_MAX || // code points, as the brief counts characters
      !isPlainText(reason, PROPOSE_REASON_MAX * 4) ||
      reason.includes('\n')
    ) {
      return refuse(
        `Say why in \`reason\`: one line of at most ${String(PROPOSE_REASON_MAX)} characters.`,
      );
    }
    entry.decided = { choice, reason: reason.trim() };
    this.#deps.changed();
    return {
      kind: 'ok',
      value: {
        proposed: choiceWords(choice),
        note: 'Shown on the card; the user still answers, and nothing is sent to the session.',
      },
    };
  }
}
