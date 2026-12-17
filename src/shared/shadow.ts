/**
 * The shadow count (sprint 7.4, P5 and P6; ADR 0027): a full-auto batch's lead proposes an answer on its workers'
 * dialogs, the user still answers, and Canopy counts per repo how often the two agree. Kept in `shadow.json` (ADR 0008
 * amended): each record's time, kind, tool, the two choices as codes and the outcome, never the request's input, an
 * option's label or the lead's reason. When a repo meets the four criteria the window says it is ready for real
 * answering, and nothing changes: real answering is a later sprint's.
 */
import type { FlyChoice, FlyDialog } from './fly';

/** What became of one dialog the lead was sent, or proposed on. */
export type ShadowOutcome =
  /** The user's answer from *Fly* was the lead's proposal. */
  | 'matched'
  /** The user answered from *Fly* with another choice. */
  | 'overridden'
  /** The lead passed: *left this to you*. */
  | 'passed'
  /** The lead proposed, and the dialog was answered in the terminal (or went): no answer from *Fly* to compare. */
  | 'terminal'
  /** The lead proposed on a request outside its limit, which it was never sent: refused, and logged. */
  | 'outside';

export const SHADOW_OUTCOMES: readonly ShadowOutcome[] = [
  'matched',
  'overridden',
  'passed',
  'terminal',
  'outside',
];

/** One record of `shadow.json`. */
export interface ShadowRecord {
  /** When it was counted, in ms since the epoch. */
  readonly at: number;
  readonly kind: 'permission' | 'question' | 'plan';
  /** The permission's tool, or `AskUserQuestion` / `ExitPlanMode`. */
  readonly tool: string;
  /** The lead's choice as a code (`choiceCode`); absent for an outcome with none. */
  readonly proposed?: string;
  /** The user's, from *Fly*; absent for an outcome with none. */
  readonly answered?: string;
  readonly outcome: ShadowOutcome;
}

export const SHADOW_VERSION = 1;

/** `shadow.json`: each repo's records, oldest first, by its folder. */
export interface ShadowFile {
  readonly version: number;
  readonly repos: Readonly<Record<string, readonly ShadowRecord[]>>;
}

/** The most records kept per repo: the oldest go first. */
export const SHADOW_KEEP = 2000;

// The criteria for real answering (the leads brief, the criteria for 7.4; sprint 7.4 P6).
export const SHADOW_MIN_PROPOSALS = 50;
export const SHADOW_MIN_DAYS = 14;
export const SHADOW_MIN_SHARE = 0.95;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A repo's count as the window shows it. */
export interface ShadowView {
  readonly matched: number;
  readonly overridden: number;
  readonly passed: number;
  readonly terminal: number;
  readonly outside: number;
  /** Proposals the share counts: matched and overridden. */
  readonly proposals: number;
  /** The matched share of them, 0 to 1; absent with none. */
  readonly share?: number;
  /** The first counted proposal's time; absent with none. */
  readonly first?: number;
  /** Each criterion, met or not. */
  readonly criteria: {
    readonly proposals: boolean;
    readonly age: boolean;
    readonly share: boolean;
    readonly outside: boolean;
  };
  /** All four met: the repo is ready for real answering, which changes nothing yet. */
  readonly ready: boolean;
}

/** A repo's count from its records, now being `now`. */
export function shadowView(records: readonly ShadowRecord[], now: number): ShadowView {
  const counts: Record<ShadowOutcome, number> = {
    matched: 0,
    overridden: 0,
    passed: 0,
    terminal: 0,
    outside: 0,
  };
  let first: number | undefined;
  for (const r of records) {
    counts[r.outcome] += 1;
    if (
      (r.outcome === 'matched' || r.outcome === 'overridden') &&
      (first === undefined || r.at < first)
    )
      first = r.at;
  }
  const proposals = counts.matched + counts.overridden;
  const share = proposals === 0 ? undefined : counts.matched / proposals;
  const criteria = {
    proposals: proposals >= SHADOW_MIN_PROPOSALS,
    age: first !== undefined && now - first >= SHADOW_MIN_DAYS * DAY_MS,
    share: share !== undefined && share >= SHADOW_MIN_SHARE,
    outside: counts.outside === 0,
  };
  return {
    ...counts,
    proposals,
    ...(share === undefined ? {} : { share }),
    ...(first === undefined ? {} : { first }),
    criteria,
    ready: criteria.proposals && criteria.age && criteria.share && criteria.outside,
  };
}

/** The criteria in the window's words, each with whether it's met: the rail's tooltip and the settings page. */
export function shadowCriteria(
  view: ShadowView,
): { readonly text: string; readonly met: boolean }[] {
  return [
    {
      text: `At least ${String(SHADOW_MIN_PROPOSALS)} proposals (${String(view.proposals)})`,
      met: view.criteria.proposals,
    },
    {
      text: `The first at least ${String(SHADOW_MIN_DAYS)} days old`,
      met: view.criteria.age,
    },
    {
      text: `At least ${String(SHADOW_MIN_SHARE * 100)}% matched (${shareText(view)})`,
      met: view.criteria.share,
    },
    { text: `None outside the limit (${String(view.outside)})`, met: view.criteria.outside },
  ];
}

/** The matched share as the window shows it: one decimal, never rounded up to a criterion it misses (94.96 → 94.9). */
export function shareText(view: Pick<ShadowView, 'share'>): string {
  if (view.share === undefined) return '–';
  const tenths = Math.floor(view.share * 1000 + 1e-9) / 10;
  return `${tenths.toFixed(1)}%`;
}

/**
 * A choice as a code, with no text from the request or the user (P6): `allow`, `deny`, `rule:<index>`, `approve`,
 * `approve-edits`, `keep-planning`, or `answers:` and each question's picked options by index (`0+2`), `+typed` for
 * typed text, `;` between questions.
 */
export function choiceCode(choice: FlyChoice, dialog: FlyDialog): string {
  switch (choice.kind) {
    case 'rule':
      return `rule:${String(choice.index)}`;
    case 'answers': {
      const questions = dialog.kind === 'question' ? dialog.questions : [];
      return `answers:${choice.answers
        .map((a, i) => {
          const labels = questions[i]?.options.map((o) => o.label) ?? [];
          const picked = a.picks
            .map((p) => labels.indexOf(p))
            .sort((x, y) => x - y)
            .map(String);
          if (a.typed !== undefined && a.typed.trim() !== '') picked.push('typed');
          return picked.join('+');
        })
        .join(';')}`;
    }
    default:
      return choice.kind;
  }
}

/**
 * Whether the user's answer is the lead's proposal (P6): the same choice; for a question, the same picks and no
 * typed text on either side.
 */
export function sameChoice(proposed: FlyChoice, answered: FlyChoice, dialog: FlyDialog): boolean {
  const code = choiceCode(proposed, dialog);
  return !code.includes('typed') && code === choiceCode(answered, dialog);
}

/** A choice in words the card and the notice use, with no text from the request: *Allow*, *Rule 2*, *Pick: A, B*. */
export function choiceWords(choice: FlyChoice): string {
  switch (choice.kind) {
    case 'allow':
      return 'Allow';
    case 'deny':
      return 'Deny';
    case 'rule':
      return `Rule ${String(choice.index + 1)}`;
    case 'approve':
      return 'Approve the plan';
    case 'approve-edits':
      return 'Approve, and accept edits';
    case 'keep-planning':
      return 'Keep planning';
    case 'answers':
      return choice.answers.map((a) => a.picks.join(', ')).join('; ');
  }
}

/** What *Fly* shows on a card about the lead (P5, P2's look B). */
export type FlyLead =
  /** Sent to the lead, not answered yet: *◌ with Session 1*. */
  | { readonly kind: 'waiting'; readonly lead: string }
  /** The lead's proposal: a ring and a *lead* badge on its button, and the reason. */
  | {
      readonly kind: 'proposed';
      readonly lead: string;
      readonly choice: FlyChoice;
      readonly reason: string;
    }
  /** *Session 1 left this to you.* */
  | { readonly kind: 'passed'; readonly lead: string }
  /** *Outside the lead's limit: … Not sent to the lead.* */
  | { readonly kind: 'outside'; readonly reason: string };

/** The most a proposal's reason may hold, in characters (P5). */
export const PROPOSE_REASON_MAX = 200;

/** Whether `data` is `shadow.json` this Canopy can read. */
export function isShadowFile(data: unknown): data is ShadowFile {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  if (typeof d['version'] !== 'number' || d['version'] < 1 || d['version'] > SHADOW_VERSION)
    return false;
  const repos = d['repos'];
  if (typeof repos !== 'object' || repos === null || Array.isArray(repos)) return false;
  return Object.values(repos).every(
    (list) =>
      Array.isArray(list) &&
      list.every((r: unknown) => {
        if (typeof r !== 'object' || r === null) return false;
        const rec = r as Record<string, unknown>;
        return (
          typeof rec['at'] === 'number' &&
          (rec['kind'] === 'permission' || rec['kind'] === 'question' || rec['kind'] === 'plan') &&
          typeof rec['tool'] === 'string' &&
          (rec['proposed'] === undefined || typeof rec['proposed'] === 'string') &&
          (rec['answered'] === undefined || typeof rec['answered'] === 'string') &&
          SHADOW_OUTCOMES.includes(rec['outcome'] as ShadowOutcome)
        );
      }),
  );
}
