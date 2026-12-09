/**
 * The repo whose issues are read, from the folder's `origin` remote (sprint 5.8, P2; issues brief, decision 4). Only
 * `origin` counts: `glab` run in a folder picks `upstream` over `origin` (P1 trial), so Canopy names the repo itself
 * with `-R`, as an `https` URL built here from the parts it checked, never the remote's text passed through.
 */
import type { IssueCli } from '../../shared/issues';
import { git } from '../git';

export interface IssueRemote {
  /** The host, lower case: `github.com`, `gitlab.com`, or a self-hosted one. */
  readonly host: string;
  /** The repo's path on the host, without `.git`: `owner/repo`, or `group/subgroup/repo` on GitLab. */
  readonly path: string;
  readonly cli: IssueCli;
  /** What `-R` is given: `https://<host>/<path>`. */
  readonly repoUrl: string;
}

const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/**
 * `github.com` is GitHub's; every other host is tried as a GitLab (maintainer, 2026-12-09): `glab` then says when it
 * has no login there. GitHub Enterprise hosts aren't recognised (brief, *Deferred*: other hosts).
 */
export function cliForHost(host: string): IssueCli {
  return host === 'github.com' ? 'gh' : 'glab';
}

/** Whether *Plans* suggests turning *Issues* on for a repo on this host: GitHub's and GitLab's own (brief, 5). */
export function suggestedHost(host: string): boolean {
  return host === 'github.com' || host === 'gitlab.com';
}

function splitRemote(url: string): { host: string; path: string } | undefined {
  // `https://host[:port]/path`, `ssh://[user@]host[:port]/path`, `git://host/path`
  const withScheme =
    /^(?:https?|ssh|git|git\+ssh|ssh\+git):\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/.exec(url);
  if (withScheme !== null) return { host: withScheme[1] ?? '', path: withScheme[2] ?? '' };
  // scp-like `[user@]host:path`, as `git clone git@github.com:owner/repo.git` writes it
  const scp = /^(?:[^@/:]+@)?([^/:]+):(?!\/)(.+)$/.exec(url);
  if (scp !== null) return { host: scp[1] ?? '', path: scp[2] ?? '' };
  return undefined;
}

/** The repo a remote URL names, or undefined when it isn't one Canopy can name safely (a local path, odd text). */
export function parseRemote(url: string): IssueRemote | undefined {
  const trimmed = url.trim();
  if (trimmed === '' || trimmed.length > 2048 || /[\s\p{Cc}]/u.test(trimmed)) return undefined;
  const parts = splitRemote(trimmed);
  if (parts === undefined) return undefined;
  const host = parts.host.toLowerCase();
  if (!HOST.test(host)) return undefined;
  const path = parts.path.replace(/\/+$/, '').replace(/\.git$/, '');
  const segments = path.split('/');
  if (segments.length < 2) return undefined;
  // A segment starts with a letter, digit or `_`, so `.`, `..` and an option-like `-x` never pass.
  if (!segments.every((s) => SEGMENT.test(s))) return undefined;
  return { host, path, cli: cliForHost(host), repoUrl: `https://${host}/${path}` };
}

/** The folder's `origin`, as a repo whose issues can be read; undefined when it has none or names no such repo. */
export async function originRemote(folder: string): Promise<IssueRemote | undefined> {
  try {
    return parseRemote(await git(folder, ['remote', 'get-url', 'origin'], 5000));
  } catch {
    return undefined;
  }
}
