/**
 * Fly's overview (sprint 7.7, P5; moved from `FlyView.tsx` by sprint 7.8): every running session as a tile under its
 * repo, whose heading carries its batch's branches as small bars and the train's state. Sprint 7.8 (the Fly focus
 * brief, decisions 2, 3 and 9) gives it a focus: one tile has a ring and the real focus (a roving `tabindex`), moved by
 * arrows by position (`fly-focus.ts`) or a click; a double click, or the tile's name, opens its session. The focused
 * tile pops out over its neighbours, which never move: twice its size, opening left or up near the edge, with its
 * session's head, last reply, plan steps and any dialog's buttons, which a click answers and its keys don't
 * (decision 8). Nothing animates.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

import type { RepoBatch } from '../../shared/batch';
import type { FlyCard } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import type { SpendMark as Spend } from '../../shared/project-settings';
import { FlyAnswer } from './FlyAnswer';
import { cardOf, popoutPlacement, type Box } from './fly-focus';
import { ClaudeCardBody, PlanSteps, Reply, SessionHead, TRAIN_WORD } from './FlyParts';
import { lastLine, overviewRepos, placeText, progressOf, sessionWhere } from './fly-view';
import { Light } from './Light';
import { lightOf, sessionLabel, usageParts, type SessionEntry } from './model';
import { ModeChip } from './ModeViews';
import { ArtifactBadge, ContextBar, PullRequestBadge } from './session-badges';
import { SpendMark } from './SpendMark';

interface Repo {
  readonly path: string;
  readonly name: string;
}

/** The gap between tiles (`.fly-tiles`), which the pop-out spans to be two tiles wide. */
const TILE_GAP = 8;

/** The overview's tiles as boxes, in the page's coordinates, for an arrow's move (`moveFocus`). */
export function tileBoxes(root: ParentNode): Box[] {
  return [...root.querySelectorAll<HTMLElement>('.fly-overview .fly-tile[data-session-key]')].map(
    (tile) => {
      const r = tile.getBoundingClientRect();
      return {
        key: tile.dataset['sessionKey'] ?? '',
        x: r.left,
        y: r.top,
        w: r.width,
        h: r.height,
      };
    },
  );
}

interface Props {
  readonly repos: readonly Repo[];
  readonly running: readonly SessionEntry[];
  readonly plans: readonly RepoPlan[];
  readonly batches: ReadonlyMap<string, RepoBatch>;
  readonly spendMarks: ReadonlyMap<string, Spend>;
  readonly replies: Readonly<Record<string, string>>;
  /** Main's cards, for the focused session's dialog. */
  readonly cards: readonly FlyCard[];
  /** The focused session's key. */
  readonly focus: string | undefined;
  /** Fly shows the overview: the focused tile takes the real focus and pops out. */
  readonly active: boolean;
  readonly onFocus: (key: string) => void;
  readonly onOpen: (sessionId: string) => void;
}

export function Overview({
  repos,
  running,
  plans,
  batches,
  spendMarks,
  replies,
  cards,
  focus,
  active,
  onFocus,
  onOpen,
}: Props) {
  const view = overviewRepos(repos, running, batches);
  const section = useRef<HTMLElement>(null);
  const focused = running.find((s) => s.key === focus);

  // The real focus follows the ring, so a screen reader names the session (the accepted default).
  useEffect(() => {
    if (!active || focus === undefined) return;
    const tile = section.current?.querySelector<HTMLElement>(
      `.fly-tile[data-session-key="${CSS.escape(focus)}"]`,
    );
    if (tile === null || tile === undefined) return;
    if (document.activeElement !== tile) tile.focus({ preventScroll: true });
    tile.scrollIntoView({ block: 'nearest' });
  }, [active, focus]);

  return (
    <section className="fly-overview" aria-label="Overview" ref={section}>
      {view.length === 0 && <p className="fly-empty">No session runs.</p>}
      {view.map(({ repo, sessions, bars, train }) => (
        <div key={repo.path} className="fly-repo">
          <div className="fly-repo-head">
            {repo.name}
            <SpendMark repoName={repo.name} mark={spendMarks.get(repo.path)} />
            <ModeChip repoName={repo.name} batch={batches.get(repo.path)} />
            {bars.length > 0 && (
              <span className="fly-bars" aria-label={`${repo.name}'s batch`}>
                {bars.map((b) => (
                  <i key={b.branch} className={`fly-state-${b.tone}`} title={b.label} />
                ))}
              </span>
            )}
            {train !== undefined && (
              <span className="fly-train" title={train.reason}>
                train {TRAIN_WORD[train.state] ?? train.state}
              </span>
            )}
          </div>
          <div className="fly-tiles">
            {sessions.map((s) => (
              <Tile
                key={s.key}
                session={s}
                plans={plans}
                reply={s.id === undefined ? undefined : replies[s.id]}
                focused={s.key === focused?.key}
                onFocus={() => {
                  onFocus(s.key);
                }}
                onOpen={() => {
                  if (s.id !== undefined) onOpen(s.id);
                }}
              />
            ))}
          </div>
        </div>
      ))}
      {active && focused !== undefined && (
        <Popout
          session={focused}
          place={placeText(
            repos.find((r) => r.path === focused.repoPath)?.name,
            sessionWhere(focused),
          )}
          plans={plans}
          reply={focused.id === undefined ? undefined : replies[focused.id]}
          card={focused.id === undefined ? undefined : cardOf(cards, focused.id)}
          onOpen={() => {
            if (focused.id !== undefined) onOpen(focused.id);
          }}
        />
      )}
    </section>
  );
}

interface TileProps {
  readonly session: SessionEntry;
  readonly plans: readonly RepoPlan[];
  readonly reply: string | undefined;
  readonly focused: boolean;
  readonly onFocus: () => void;
  readonly onOpen: () => void;
}

/** One session's tile (7.7, P5): a click focuses it, a double click or its name opens it (the accepted default). */
function Tile({ session: s, plans, reply, focused, onFocus, onOpen }: TileProps) {
  const progress = progressOf(s, plans);
  const line = lastLine(reply);
  const parts = usageParts(s.usage);
  const pr = s.usage?.pullRequest;
  return (
    <article
      className={focused ? 'fly-tile focused' : 'fly-tile'}
      aria-label={sessionLabel(s)}
      aria-current={focused ? 'true' : undefined}
      tabIndex={focused ? 0 : -1}
      data-session-key={s.key}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button') !== null) return;
        onFocus();
      }}
      onFocus={(event) => {
        if (event.target === event.currentTarget && !focused) onFocus();
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('button') !== null) return;
        onOpen();
      }}
    >
      <div className="fly-session-top">
        <Light light={lightOf(s)} />
        <button type="button" className="fly-tile-name" title="Open this session" onClick={onOpen}>
          {sessionLabel(s)}
        </button>
        {s.branch !== undefined && <span className="fly-branch">{s.branch}</span>}
      </div>
      {progress !== undefined && (
        <span className="fly-progress">
          {progress.label}
          {progress.progress !== undefined && progress.progress.total > 0 && (
            <>
              <span className="fly-bar" aria-hidden="true">
                <i
                  style={{
                    width: `${String(Math.round((100 * progress.progress.done) / progress.progress.total))}%`,
                  }}
                />
              </span>
              {progress.progress.done}/{progress.progress.total}
            </>
          )}
          {progress.text !== undefined && (
            <span className="fly-progress-text">{progress.text}</span>
          )}
        </span>
      )}
      {line !== '' && (
        <span className="fly-last-reply" title={line}>
          {line}
        </span>
      )}
      {(parts?.contextPercent !== undefined || pr !== undefined || s.artifact !== undefined) && (
        <div className="fly-tile-marks">
          {parts?.contextPercent !== undefined && (
            <span className="fly-tile-context">
              <ContextBar parts={parts} />
            </span>
          )}
          {pr !== undefined && s.id !== undefined && <PullRequestBadge sessionId={s.id} pr={pr} />}
          {s.artifact !== undefined && s.id !== undefined && (
            <ArtifactBadge sessionId={s.id} artifact={s.artifact} />
          )}
        </div>
      )}
    </article>
  );
}

interface PopoutProps {
  readonly session: SessionEntry;
  readonly place: string;
  readonly plans: readonly RepoPlan[];
  readonly reply: string | undefined;
  readonly card: FlyCard | undefined;
  readonly onOpen: () => void;
}

/**
 * The focused tile's pop-out (decision 3), drawn over the tiles to its right and below, which never move: placed
 * after each render and on a scroll or a resize, from the tile's box and its own size (`popoutPlacement`).
 */
function Popout({ session, place, plans, reply, card, onOpen }: PopoutProps) {
  const pop = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // Its own parent, the overview's section: on a remount (back from the HUD) the section's ref isn't set yet when
    // this runs, as a parent's ref is attached after its children's layout effects.
    const element = pop.current;
    const area = element?.parentElement;
    if (element === null || area === null || area === undefined) return;
    const place = () => {
      const tile = area.querySelector<HTMLElement>(
        `.fly-tile[data-session-key="${CSS.escape(session.key)}"]`,
      );
      if (tile === null) return;
      const a = area.getBoundingClientRect();
      const t = tile.getBoundingClientRect();
      const box = {
        key: session.key,
        x: t.left - a.left + area.scrollLeft,
        y: t.top - a.top + area.scrollTop,
        w: t.width,
        h: t.height,
      };
      const visible = {
        x: area.scrollLeft,
        y: area.scrollTop,
        w: area.clientWidth,
        h: area.clientHeight,
      };
      element.style.width = `${String(Math.min(2 * t.width + TILE_GAP, visible.w))}px`;
      element.style.minHeight = `${String(Math.min(2 * t.height + TILE_GAP, visible.h))}px`;
      element.style.maxHeight = `${String(visible.h)}px`;
      const at = popoutPlacement(box, { w: element.offsetWidth, h: element.offsetHeight }, visible);
      element.style.left = `${String(at.x)}px`;
      element.style.top = `${String(at.y)}px`;
      element.dataset['opens'] = `${at.left ? 'left' : 'right'} ${at.up ? 'up' : 'down'}`;
    };
    place();
    area.addEventListener('scroll', place);
    const resized = new ResizeObserver(place);
    resized.observe(area);
    resized.observe(element);
    return () => {
      area.removeEventListener('scroll', place);
      resized.disconnect();
    };
  });
  const dialog = card !== undefined && card.kind === 'needs-you' && card.dialog !== undefined;
  return (
    <aside
      ref={pop}
      className="fly-popout"
      aria-label={`${sessionLabel(session)}, focused`}
      data-session-key={session.key}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('button, textarea, input') !== null) return;
        onOpen();
      }}
    >
      <SessionHead session={session} place={place} plans={plans} card={card} />
      <Reply className="fly-reply fly-popout-reply" text={reply} />
      <PlanSteps session={session} plans={plans} />
      {dialog && (
        <div className="fly-popout-dialog">
          <ClaudeCardBody card={card} />
          {/* Decision 8: its buttons answer on a click; its keys don't, so arrows over tiles never misfire. */}
          <FlyAnswer card={card} active={false} />
        </div>
      )}
    </aside>
  );
}
