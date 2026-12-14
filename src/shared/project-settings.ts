/**
 * Project settings (sprint 7.5; the leads brief's decisions 7 and 11): the Claude Code permission mode a repo's
 * sessions start in, and a spend figure a day whose passing is logged in *Activity*. Both are kept per repo folder in
 * `settings.json` (ADR 0015) and checked in main before they're saved.
 */

/**
 * A permission mode a repo's sessions can start in (P1, maintainer 2026-12-14): `manual` asks as Claude Code's own
 * default does, so a repo can ask for prompts when the user's own default is auto. `plan`, `dontAsk` and
 * `bypassPermissions` aren't offered; the user's extra arguments can still pass them.
 */
export type PermissionMode = 'manual' | 'acceptEdits' | 'auto';

/** A repo's choice: one of the modes, or the user's own default (no flag). */
export type RepoPermissionMode = 'default' | PermissionMode;

export const PERMISSION_MODES: readonly PermissionMode[] = ['manual', 'acceptEdits', 'auto'];

export function isPermissionMode(value: unknown): value is PermissionMode {
  return value === 'manual' || value === 'acceptEdits' || value === 'auto';
}

export function isRepoPermissionMode(value: unknown): value is RepoPermissionMode {
  return value === 'default' || isPermissionMode(value);
}

/** The choices on a repo's settings page, in order. */
export const PERMISSION_MODE_CHOICES: readonly {
  readonly value: RepoPermissionMode;
  readonly label: string;
}[] = [
  { value: 'default', label: 'Your default' },
  { value: 'manual', label: 'Manual' },
  { value: 'acceptEdits', label: 'Accept edits' },
  { value: 'auto', label: 'Auto' },
];

/** The highest spend figure a day Canopy takes, in dollars (P5). */
export const SPEND_FIGURE_MAX = 10_000;

export type CheckedSpendFigure =
  | { readonly ok: true; readonly value: number | undefined }
  | { readonly ok: false; readonly reason: string };

/**
 * Checks a spend figure (P5): `null` clears it; otherwise a positive number of dollars up to `SPEND_FIGURE_MAX`, with at
 * most two decimals.
 */
export function checkSpendFigure(value: unknown): CheckedSpendFigure {
  if (value === null) return { ok: true, value: undefined };
  if (typeof value !== 'number' || !Number.isFinite(value))
    return { ok: false, reason: 'The spend figure must be a number of dollars.' };
  if (value <= 0) return { ok: false, reason: 'The spend figure must be more than $0.' };
  if (value > SPEND_FIGURE_MAX)
    return {
      ok: false,
      reason: `The spend figure can be at most $${SPEND_FIGURE_MAX.toLocaleString('en-US')}.`,
    };
  if (Math.abs(Math.round(value * 100) - value * 100) > 1e-6)
    return { ok: false, reason: 'The spend figure takes at most two decimals.' };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

/** What setting a repo's spend figure gives the window: refused with why, or saved. */
export type SetSpendFigureResult =
  { readonly kind: 'saved' } | { readonly kind: 'refused'; readonly reason: string };
