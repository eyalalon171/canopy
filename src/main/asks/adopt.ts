/**
 * `train` `adopt` as an ask (sprint 5.24, P1 to P3; T5-72): the lead asks the user to widen its batch by one branch,
 * with a boundary it writes and the branch's place in the train. Every refusal comes at the call, before any ask; a
 * branch already batched is answered with no ask. Nothing changes before *Confirm*: a declined ask leaves the branch a
 * train of one, and its session is told nothing. On *Confirm* the branch joins the batch, and its session gets one
 * message from Canopy: the lead's boundary verbatim, then Canopy's fixed rules for a worker in a batch, which stand in
 * for the start prompt the branch never had.
 */
import { ranBy, type AskHow, type AskSpec } from './list';
import { PROMPT_MAX_BYTES } from './start-session';

/** What the ask needs of the batch (`BatchService`). */
export interface AdoptModel {
  adoptCheck(
    repoPath: string,
    caller: string,
    name: string,
    after: string | undefined,
  ): Promise<
    | { kind: 'error'; message: string }
    | { kind: 'already'; branch: string }
    | {
        kind: 'ok';
        branch: string;
        sessions: readonly { id: string; name?: string }[];
        after?: string;
        place: string;
      }
  >;
  adopt(
    repoPath: string,
    caller: string,
    name: string,
    after: string | undefined,
    handover: string,
  ): Promise<{ kind: 'ok'; branch: string; place: string } | { kind: 'error'; message: string }>;
}

/** Canopy's rules for a worker in a batch (P3): fixed text, the same for every repo; the boundary holds the repo's. */
export const WORKER_RULES: readonly string[] = [
  'Commit no roadmap row or Changelog line: send them to the lead in your end message.',
  "The user's Confirm of this adoption covers your commits, the push of your own branch and its draft PR. Merging, " +
    'deleting a branch and removing a worktree still wait for the user.',
  'Heavy runs go one at a time, as the boundary says.',
  "Ready means `gate` with `kind: check` on your pushed head, never the repo's full gate.",
];

/**
 * The one message the adopted branch's session gets (P3): the lead's boundary verbatim, then Canopy's rules. Since 7.6
 * (P4), an adoption in a semi-auto batch says it ran on the user's tick at the batch's start, which then covers the
 * worker's commits as the *Confirm* does; T5-154: naming the batch's own mode, full-auto too.
 */
export function handoverText(
  lead: string,
  item: string,
  boundary: string,
  how: AskHow = 'confirmed',
): string {
  const head =
    how === 'confirmed'
      ? `The user confirmed: ${lead} adopted ${item} into its batch, which merges as a train. The lead's boundary:`
      : `${lead} adopted ${item} into its batch, which merges as a train, with no Confirm: the user made the batch ${how} at its start, and that covers this adoption. The lead's boundary:`;
  return [
    head,
    '',
    boundary,
    '',
    "Canopy's rules for a worker in a batch:",
    ...WORKER_RULES.map((r) => `- ${r}`),
  ].join('\n');
}

/** What the ask shows of a branch: its item, else its name. */
function shown(branch: string, item: string | undefined): string {
  return item ?? branch;
}

/**
 * The adopt ask, or why there's none (a string), or `already` when the branch is in the batch: the caller is the lead,
 * shown by `lead`; `args` are the tool's.
 */
export async function adoptAsk(
  model: AdoptModel,
  repoPath: string,
  caller: { readonly id: string; readonly name: string },
  args: { readonly branch: unknown; readonly boundary: unknown; readonly after: unknown },
  itemOf: (branch: string) => string | undefined,
): Promise<AskSpec | { readonly already: string } | string> {
  const name = typeof args.branch === 'string' ? args.branch.trim() : '';
  if (name === '') return 'Name the branch to adopt: `branch`, by item or branch.';
  const boundary = typeof args.boundary === 'string' ? args.boundary.trim() : '';
  if (boundary === '')
    return "Write the branch's boundary: `boundary`, what it owns, shares and runs, as a start prompt says.";
  if (Buffer.byteLength(boundary, 'utf8') > PROMPT_MAX_BYTES)
    return `The boundary is over ${String(PROMPT_MAX_BYTES / 1024)} KiB.`;
  if (args.after !== undefined && typeof args.after !== 'string')
    return '`after` is an item or branch of the batch.';
  const after =
    typeof args.after === 'string' && args.after.trim() !== '' ? args.after.trim() : undefined;

  const checked = await model.adoptCheck(repoPath, caller.id, name, after);
  if (checked.kind === 'error') return checked.message;
  if (checked.kind === 'already') return { already: checked.branch };
  const { branch } = checked;
  const item = shown(branch, itemOf(branch));
  const sessions = checked.sessions.map((s) => s.name ?? 'a session').join(', ');
  return {
    kind: 'adopt',
    title: `Adopt ${item} into its batch`,
    details: [`Branch ${branch}, its session ${sessions}`, `Place in the train: ${checked.place}`],
    // Sprint 5.25, P3: the finer point behind *Details*.
    notes: [
      'Its worker will commit, push its own branch and open its draft PR with no ask, as the batch’s start allows.',
    ],
    text: { label: 'Boundary', body: boundary },
    act: async (_on, how) => {
      const done = await model.adopt(
        repoPath,
        caller.id,
        branch,
        checked.after,
        handoverText(caller.name, item, boundary, how), // sprint 7.6, P4
      );
      if (done.kind === 'error') throw new Error(done.message);
      return `${ranBy(how)}: ${item} is adopted into your batch, ${done.place}. Its session has your boundary and Canopy's rules.`;
    },
  };
}
