/**
 * A repo's roadmaps beyond its first, in *Settings* under *Plan source* (sprint 5.13, P2): each with its key, which
 * its items carry outside its own files (`ops-1.2`), and where Canopy looks for roadmaps to offer. Main checks every
 * path, key and folder before it saves them, and finds the roadmaps itself: the window gets paths, never a file.
 */
import { useState } from 'react';

import type { Repo } from '../../shared/api';
import { suggestPlanKey, type KeyedPlanPath } from '../../shared/plan';

interface Props {
  readonly repo: Repo;
  /** The roadmaps main found on the default branch, as it last said. */
  readonly found: readonly string[];
  /** Saves the roadmaps beyond the first; resolves why main refused them, or undefined. */
  readonly onChange: (repo: Repo, plans: readonly KeyedPlanPath[]) => Promise<string | undefined>;
}

/** The *Look for plans in* choices: the whole repo, `docs/`, or a folder the user names. */
type Scope = 'repo' | 'docs' | 'folder';

function scopeOf(search: string | undefined): Scope {
  if (search === undefined) return 'repo';
  return search === 'docs' ? 'docs' : 'folder';
}

export function MorePlansField({ repo, found, onChange }: Props) {
  const more = repo.morePlans ?? [];
  const first = repo.plan.kind === 'canopy' ? repo.plan.path : undefined;
  const [error, setError] = useState<string>();
  const [path, setPath] = useState('');
  const [key, setKey] = useState('');
  /** Keys typed beside the offered files, by path. */
  const [offerKeys, setOfferKeys] = useState<Readonly<Record<string, string>>>({});

  // A different repo, or other roadmaps found: start the fields again (as PlanSourceField does, during render), so
  // an error about an offer that's gone goes with it.
  const now = `${repo.path}\0${found.join('\0')}`;
  const [last, setLast] = useState(now);
  if (now !== last) {
    setLast(now);
    setError(undefined);
    setPath('');
    setKey('');
    setOfferKeys({});
  }

  const taken = more.map((p) => p.key);
  const save = async (plans: readonly KeyedPlanPath[]) => {
    const reason = await onChange(repo, plans);
    setError(reason);
    return reason === undefined;
  };
  const offered = found.filter((f) => f !== first && !more.some((p) => p.path === f));

  return (
    <>
      <div className="settings-field">
        <span id="repo-more-plans">Other plans</span>
        {more.length === 0 ? (
          <span className="settings-help">
            None. A second roadmap gets a key, which its sprints, tasks and branches carry outside
            its own files: <code>ops-1.2</code>, <code>sprint-ops-1.2-…</code>.
          </span>
        ) : (
          <ul className="more-plans" aria-labelledby="repo-more-plans">
            {more.map((p) => (
              <li key={p.path}>
                <code>{p.path}</code> <span className="more-plans-key">key {p.key}</span>{' '}
                <button
                  type="button"
                  aria-label={`Remove ${p.path}`}
                  onClick={() => {
                    void save(more.filter((o) => o.path !== p.path));
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {offered.map((file) => {
        const offerKey = offerKeys[file] ?? suggestPlanKey(file, taken);
        return (
          <p className="settings-offer" role="note" key={file}>
            {file} is in Canopy&apos;s plan format.{' '}
            <input
              className="more-plans-key-input"
              aria-label={`Key for ${file}`}
              spellCheck={false}
              autoComplete="off"
              value={offerKey}
              onChange={(event) => {
                setOfferKeys({ ...offerKeys, [file]: event.target.value });
              }}
            />{' '}
            <button
              type="button"
              className="primary"
              onClick={() => {
                void save([...more, { path: file, key: offerKey.trim() }]);
              }}
            >
              Add it
            </button>
          </p>
        );
      })}
      <div className="settings-field more-plans-add">
        <label htmlFor="repo-plan-add-path">Add a plan</label>
        <div className="more-plans-row">
          <input
            id="repo-plan-add-path"
            spellCheck={false}
            autoComplete="off"
            placeholder="ops/roadmap.md"
            value={path}
            onChange={(event) => {
              setPath(event.target.value);
              if (key === '' || key === suggestPlanKey(path, taken))
                setKey(
                  event.target.value.trim() === '' ? '' : suggestPlanKey(event.target.value, taken),
                );
            }}
          />
          <input
            className="more-plans-key-input"
            aria-label="Its key"
            spellCheck={false}
            autoComplete="off"
            placeholder="key"
            value={key}
            onChange={(event) => {
              setKey(event.target.value);
            }}
          />
          <button
            type="button"
            disabled={path.trim() === '' || key.trim() === ''}
            onClick={() => {
              void save([...more, { path: path.trim(), key: key.trim() }]).then((saved) => {
                if (saved) {
                  setPath('');
                  setKey('');
                }
              });
            }}
          >
            Add
          </button>
        </div>
      </div>
      {error !== undefined && (
        <span className="settings-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

interface SearchProps {
  readonly repo: Repo;
  /** Saves where Canopy looks; resolves why main refused it, or undefined. */
  readonly onSearch: (repo: Repo, folder: string | undefined) => Promise<string | undefined>;
}

/** *Look for plans in*: where Canopy looks for roadmaps to offer, shown whether the source is on or off. */
export function PlanSearchField({ repo, onSearch }: SearchProps) {
  const [error, setError] = useState<string>();
  const [scope, setScope] = useState<Scope>(scopeOf(repo.planSearch));
  const [folder, setFolder] = useState(scope === 'folder' ? (repo.planSearch ?? '') : '');
  const [last, setLast] = useState(`${repo.path}\0${repo.planSearch ?? ''}`);
  const now = `${repo.path}\0${repo.planSearch ?? ''}`;
  if (now !== last) {
    setLast(now);
    setError(undefined);
    setScope(scopeOf(repo.planSearch));
    setFolder(scopeOf(repo.planSearch) === 'folder' ? (repo.planSearch ?? '') : '');
  }
  const search = async (value: string | undefined) => {
    setError(await onSearch(repo, value));
  };

  return (
    <>
      <div className="settings-field">
        <label htmlFor="repo-plan-search">Look for plans in</label>
        <select
          id="repo-plan-search"
          value={scope}
          onChange={(event) => {
            const next = event.target.value as Scope;
            setScope(next);
            if (next === 'repo') void search(undefined);
            if (next === 'docs') void search('docs');
          }}
        >
          <option value="repo">The whole repo</option>
          <option value="docs">docs/ only</option>
          <option value="folder">A folder…</option>
        </select>
        {scope === 'folder' && (
          <input
            id="repo-plan-search-folder"
            className="more-plans-folder"
            aria-label="The folder to look in"
            spellCheck={false}
            autoComplete="off"
            placeholder="plans"
            value={folder}
            onChange={(event) => {
              setFolder(event.target.value);
            }}
            onBlur={() => {
              if (folder.trim() !== '' && folder.trim() !== repo.planSearch) void search(folder);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && folder.trim() !== '') void search(folder);
            }}
          />
        )}
        <span className="settings-help">
          Where Canopy looks for other roadmaps in the format to offer, among the files committed on
          the default branch.
        </span>
      </div>
      {error !== undefined && (
        <span className="settings-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
