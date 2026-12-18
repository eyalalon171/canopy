/**
 * Sprint 7.6 (P4): an ask a semi-auto batch's lead makes about its own batch runs at once with no *Confirm*, and the
 * tool answers at once, as for an ask that waits: the outcome comes as a notice from Canopy. Its own module, as both the
 * action tools and `train` `adopt` run one, and neither may import the other (`tools.ts` spreads both).
 */
import type { BatchMode } from '../../shared/modes';
import type { AskList, AskSpec } from '../asks/list';
import type { ToolAnswer } from './tools';

/**
 * Runs `spec` for `caller` with no *Confirm*, and answers at once, naming `mode`, the mode of the caller's batch that
 * covers it (T5-154: a full-auto batch's answer said semi-auto).
 */
export function runSemiAuto(
  asks: AskList,
  caller: Parameters<AskList['run']>[0],
  spec: AskSpec,
  mode: BatchMode,
): ToolAnswer {
  void asks.run(caller, spec, mode).catch((error: unknown) => {
    console.error(`Canopy: a ${mode} ask failed:`, error);
  });
  return {
    kind: 'ok',
    value: {
      ran: `with no Confirm: ${spec.title}`,
      next: `Your batch is ${mode}, by the user's choice at its start. The outcome comes as a notice from Canopy.`,
    },
  };
}

/**
 * T5-155: what a full-auto lead is told of its `merge` and the repo's *Issues* (ADR 0020), which the merge needs: at its
 * batch's start and in `batch`.
 */
export function mergeIssuesLine(issues: boolean): string {
  return issues
    ? "A full-auto merge runs through the user's gh or glab, which needs the repo's Issues setting on: it is on."
    : "The repo's Issues setting is off, so a full-auto `merge` would stop at its first pull request: ask the user to turn it on in the repo's settings before the merge.";
}
