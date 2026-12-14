/**
 * The Usage view (sprint 2.8, P7, ADR 0017): spend and session time per day, and totals per repo and per session,
 * from Canopy's own records in main. Opened from the sidebar like Settings, over the session pane. Spend is the agent's
 * own estimate at list price; time is how long each session spent in each light while Canopy ran.
 *
 * Each session's active and working time stand beside its spend, and hovering a day's bar or a split shows a card of
 * its time in each light (T2-34).
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import {
  USAGE_LIGHTS,
  type LightTime,
  type Repo,
  type UsageLight,
  type UsageRange,
  type UsageSummary,
} from '../../shared/api';
import { folderName } from './model';
import { repoHue } from './repo-tint';
import {
  activeOf,
  durationScale,
  formatDay,
  formatDuration,
  formatDurationTick,
  formatUsd,
  formatUsdTick,
  labelledDays,
  layoutBars,
  lightsWithTime,
  niceScale,
  placeCard,
  timeStack,
  totalOf,
  workingOf,
  yOf,
  type ChartBox,
  type Rect,
  type Scale,
} from './usage-chart';

const RANGES: readonly { range: UsageRange; label: string }[] = [
  { range: 7, label: '7 days' },
  { range: 30, label: '30 days' },
  { range: 90, label: '90 days' },
  { range: 'all', label: 'All' },
];

export const USAGE_LIGHT_NAMES: Readonly<Record<UsageLight, string>> = {
  working: 'Working',
  needs_you: 'Needs you',
  background: 'Background',
  idle: 'Idle (finished or seen)',
};

/** How often an open view asks again, so a running session's time keeps up. */
const REFRESH_MS = 60_000;

interface Props {
  readonly repos: readonly Repo[];
  readonly onClose: () => void;
}

export function UsageView({ repos, onClose }: Props) {
  const [range, setRange] = useState<UsageRange>(30);
  const [summary, setSummary] = useState<UsageSummary>();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    root.current?.focus();
  }, []);

  useEffect(() => {
    let live = true;
    const load = () => {
      void window.canopy.usageSummary(range).then((next) => {
        if (live) setSummary(next);
      });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [range]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) onClose();
  };

  const repoName = (path: string) => repos.find((r) => r.path === path)?.name ?? folderName(path);
  // Sprint 7.5 (P7): Canopy's own session alone is something to show.
  const empty =
    summary !== undefined && summary.sessions.length === 0 && summary.canopy === undefined;

  return (
    <div
      className="settings-overlay usage-overlay"
      role="region"
      aria-label="Usage"
      tabIndex={-1}
      ref={root}
      onKeyDown={onKeyDown}
    >
      <div className="settings-body usage-body">
        <button type="button" className="settings-close" aria-label="Close usage" onClick={onClose}>
          ×
        </button>
        <h2>Usage</h2>
        <p className="settings-sub usage-sub">
          Spend is Claude Code&apos;s own estimate at list price, not what a subscription bills.
          Time is how long each session spent in each light while Canopy ran. Kept on this machine
          only.
        </p>
        <div className="usage-ranges" role="group" aria-label="Range">
          {RANGES.map(({ range: r, label }) => (
            <button
              key={label}
              type="button"
              className={r === range ? 'usage-range on' : 'usage-range'}
              aria-pressed={r === range}
              onClick={() => {
                setRange(r);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {summary?.warning !== undefined && <p className="message">{summary.warning}</p>}
        {summary === undefined ? null : empty ? (
          <p className="usage-empty">
            Nothing recorded in this range yet. Canopy adds each session&apos;s spend and time while
            it runs.
          </p>
        ) : (
          <UsageContent summary={summary} range={range} repoName={repoName} />
        )}
      </div>
    </div>
  );
}

function UsageContent({
  summary,
  range,
  repoName,
}: {
  summary: UsageSummary;
  range: UsageRange;
  repoName: (path: string) => string;
}) {
  const spend = summary.days.reduce((sum, d) => sum + d.costUsd, 0);
  const time = sumTimes(summary.days.map((d) => d.time));
  const rangeLabel = range === 'all' ? 'all' : `${String(range)} days`;
  const [hover, setHover] = useState<Hover>();
  const hide = () => {
    setHover(undefined);
  };
  const show: ShowCard = (anchor, card) => {
    setHover({ ...card, anchor: anchor.getBoundingClientRect() });
  };
  // A card stays where its anchor was: a scroll moves the anchor away, so it goes.
  useEffect(() => {
    if (hover === undefined) return;
    window.addEventListener('scroll', hide, true);
    return () => {
      window.removeEventListener('scroll', hide, true);
    };
  }, [hover]);
  return (
    <>
      <div className="usage-tiles">
        <Tile label={`Spend, ${rangeLabel}`} value={formatUsd(spend)} />
        <Tile label="Session time" value={formatDuration(totalOf(time))} />
        <Tile label="Claude working" value={formatDuration(time.working)} />
        <Tile label="Waiting on you (needs you)" value={formatDuration(time.needs_you)} />
      </div>
      <section className="usage-chart" aria-label="Spend per day">
        <h3>Spend per day</h3>
        <SpendChart summary={summary} show={show} hide={hide} />
      </section>
      <section className="usage-chart" aria-label="Session time per day, by light">
        <h3>Session time per day, by light</h3>
        <Legend />
        <TimeChart summary={summary} show={show} hide={hide} />
      </section>
      <div className="usage-tables">
        <section className="usage-chart" aria-label="Per repo">
          <h3>Per repo</h3>
          <table className="usage-table">
            <thead>
              <tr>
                <th>Repo</th>
                <th className="n">Spend</th>
                <th className="n">Time</th>
                <ActiveHeads />
                <th>Split</th>
              </tr>
            </thead>
            <tbody>
              {summary.repos.map((r) => (
                <tr key={r.repoPath}>
                  <td title={r.repoPath}>
                    <Swatch path={r.repoPath} />
                    {repoName(r.repoPath)}
                  </td>
                  <td className="n">{formatUsd(r.costUsd)}</td>
                  <td className="n">{formatDuration(totalOf(r.time))}</td>
                  <ActiveCells time={r.time} />
                  <td>
                    <Split
                      time={r.time}
                      card={{ heading: repoName(r.repoPath), costUsd: r.costUsd, time: r.time }}
                      show={show}
                      hide={hide}
                    />
                  </td>
                </tr>
              ))}
              {/* Sprint 7.5 (P7, T7-1): Canopy's own session, a line of its own: it belongs to no repo. */}
              {summary.canopy !== undefined && (
                <tr className="usage-canopy">
                  <td title="Canopy's own session: it belongs to no repo, so it's in no repo's total or spend figure">
                    Canopy
                  </td>
                  <td className="n">{formatUsd(summary.canopy.costUsd)}</td>
                  <td className="n">{formatDuration(totalOf(summary.canopy.time))}</td>
                  <ActiveCells time={summary.canopy.time} />
                  <td>
                    <Split
                      time={summary.canopy.time}
                      card={{
                        heading: 'Canopy',
                        costUsd: summary.canopy.costUsd,
                        time: summary.canopy.time,
                      }}
                      show={show}
                      hide={hide}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
        <section className="usage-chart usage-sessions" aria-label="Per session">
          <h3>Per session</h3>
          <table className="usage-table">
            <thead>
              <tr>
                <th>Session</th>
                <th>Days</th>
                <th className="n">Spend</th>
                <th className="n">Time</th>
                <ActiveHeads />
                <th>Split</th>
              </tr>
            </thead>
            <tbody>
              {summary.sessions.map((s) => (
                <tr key={s.sessionId} data-session-id={s.sessionId}>
                  <td
                    className="usage-session-label"
                    title={`${s.label ?? ''} · ${repoName(s.repoPath)}`}
                  >
                    <Swatch path={s.repoPath} />
                    {s.label ?? <i>No prompt yet</i>}
                  </td>
                  <td className="usage-days">
                    {s.firstDay === s.lastDay
                      ? formatDay(s.firstDay)
                      : `${formatDay(s.firstDay)} – ${formatDay(s.lastDay)}`}
                  </td>
                  <td className="n">{formatUsd(s.costUsd)}</td>
                  <td className="n">{formatDuration(totalOf(s.time))}</td>
                  <ActiveCells time={s.time} />
                  <td>
                    <Split
                      time={s.time}
                      card={{
                        heading: s.label ?? 'No prompt yet',
                        costUsd: s.costUsd,
                        time: s.time,
                      }}
                      show={show}
                      hide={hide}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      {hover !== undefined && <HoverCard hover={hover} />}
    </>
  );
}

/** The tables' active and working columns (T2-34), beside the time in all. */
function ActiveHeads() {
  return (
    <>
      <th className="n" title="Every light but idle">
        Active
      </th>
      <th className="n" title="Working and background: neither idle nor needs you">
        Working
      </th>
    </>
  );
}

function ActiveCells({ time }: { time: LightTime }) {
  return (
    <>
      <td className="n usage-active">{formatDuration(activeOf(time))}</td>
      <td className="n usage-working">{formatDuration(workingOf(time))}</td>
    </>
  );
}

/** What a hover card shows (T2-34): a day's or a row's spend and its time in each light. */
interface Card {
  readonly heading: string;
  readonly costUsd: number;
  readonly time: LightTime;
}

interface Hover extends Card {
  /** Where its anchor was, in window coordinates, when the hover began. */
  readonly anchor: Rect;
}

type ShowCard = (anchor: Element, card: Card) => void;

/** The card itself: in the window's coordinates, above its anchor, measured before it shows. */
function HoverCard({ hover }: { hover: Hover }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const card = ref.current;
    if (card === null) return;
    setAt(
      placeCard(
        hover.anchor,
        { width: card.offsetWidth, height: card.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [hover]);
  const { time } = hover;
  return (
    <div
      ref={ref}
      className="usage-card"
      role="tooltip"
      style={at === undefined ? { left: 0, top: 0, visibility: 'hidden' } : at}
    >
      <div className="usage-card-head">{hover.heading}</div>
      <CardRow label="Spend" value={formatUsd(hover.costUsd)} />
      {lightsWithTime(time).map(({ light, ms }) => (
        <CardRow
          key={light}
          label={
            <>
              <i className={`usage-key usage-key-${light}`} aria-hidden="true" />
              {USAGE_LIGHT_NAMES[light]}
            </>
          }
          value={formatDuration(ms)}
        />
      ))}
      <div className="usage-card-sums">
        <CardRow label="Active (all but idle)" value={formatDuration(activeOf(time))} />
        <CardRow label="Working + background" value={formatDuration(workingOf(time))} />
        <CardRow label="In all" value={formatDuration(totalOf(time))} />
      </div>
    </div>
  );
}

function CardRow({ label, value }: { label: ReactNode; value: string }) {
  return (
    <div className="usage-card-row">
      <span>{label}</span>
      <span className="n">{value}</span>
    </div>
  );
}

function sumTimes(times: readonly LightTime[]): LightTime {
  const out: Record<UsageLight, number> = { working: 0, background: 0, needs_you: 0, idle: 0 };
  for (const t of times) for (const l of USAGE_LIGHTS) out[l] += t[l];
  return out;
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="usage-tile">
      <div className="usage-tile-label">{label}</div>
      <div className="usage-tile-value">{value}</div>
    </div>
  );
}

/** A repo's own hue, as its tint in the sidebar. */
function Swatch({ path }: { path: string }) {
  return (
    <span
      className="usage-swatch"
      style={{ background: `hsl(${String(repoHue(path))} 45% 55%)` }}
      aria-hidden="true"
    />
  );
}

function Legend() {
  return (
    <div className="usage-legend">
      {USAGE_LIGHTS.map((light) => (
        <span key={light}>
          <i className={`usage-key usage-key-${light}`} aria-hidden="true" />
          {USAGE_LIGHT_NAMES[light]}
        </span>
      ))}
    </div>
  );
}

/** A thin bar of the time split by light, in the tables; hovered or focused, its card. */
function Split({
  time,
  card,
  show,
  hide,
}: {
  time: LightTime;
  card: Card;
  show: ShowCard;
  hide: () => void;
}) {
  const total = totalOf(time);
  const label = lightsWithTime(time)
    .map(({ light, ms }) => `${USAGE_LIGHT_NAMES[light]} ${formatDuration(ms)}`)
    .join(' · ');
  const open = (event: { currentTarget: Element }) => {
    show(event.currentTarget, card);
  };
  return (
    <span
      className="usage-split"
      role="img"
      aria-label={label}
      tabIndex={0}
      onMouseEnter={open}
      onFocus={open}
      onMouseLeave={hide}
      onBlur={hide}
    >
      {total > 0 &&
        USAGE_LIGHTS.filter((l) => time[l] > 0).map((l) => (
          <i key={l} className={`usage-key-${l}`} style={{ flexGrow: time[l] / total }} />
        ))}
    </span>
  );
}

const BOX: ChartBox = { width: 900, height: 180, left: 44, bottom: 22, top: 8 };

interface ChartProps {
  readonly summary: UsageSummary;
  readonly show: ShowCard;
  readonly hide: () => void;
}

/** A day's bar's card: its spend and its time in each light, whichever chart it's hovered in. */
const dayCard = (day: UsageSummary['days'][number]): Card => ({
  heading: formatDay(day.day),
  costUsd: day.costUsd,
  time: day.time,
});

function SpendChart({ summary, show, hide }: ChartProps) {
  const scale = niceScale(Math.max(...summary.days.map((d) => d.costUsd)));
  const bars = layoutBars(
    summary.days.map((d) => [{ key: 'spend' as const, value: d.costUsd }]),
    BOX,
    scale,
  );
  return (
    <Chart summary={summary} scale={scale} tick={formatUsdTick} label="Spend per day">
      {bars.map((bar, i) => {
        const day = summary.days[i];
        if (day === undefined) return null;
        return (
          <g
            key={day.day}
            className="usage-bar"
            data-day={day.day}
            onMouseEnter={(event) => {
              show(event.currentTarget, dayCard(day));
            }}
            onMouseLeave={hide}
          >
            <rect
              className="usage-hit"
              x={bar.x}
              y={BOX.top}
              width={bar.width}
              height={BOX.height - BOX.top - BOX.bottom}
            />
            {bar.segments.map((s) => (
              <rect
                key={s.key}
                className="usage-spend"
                x={bar.x}
                y={s.y}
                width={bar.width}
                height={s.height}
                rx={3}
              />
            ))}
          </g>
        );
      })}
    </Chart>
  );
}

function TimeChart({ summary, show, hide }: ChartProps) {
  const hatch = useId();
  const scale = durationScale(Math.max(...summary.days.map((d) => totalOf(d.time))));
  const bars = layoutBars(
    summary.days.map((d) => timeStack(d.time)),
    BOX,
    scale,
  );
  return (
    <Chart
      summary={summary}
      scale={scale}
      tick={(ms) => formatDurationTick(ms, scale)}
      label="Session time per day, by light"
      defs={
        <pattern
          id={hatch}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect className="usage-hatch-bg" width="6" height="6" />
          <rect className="usage-hatch-line" width="3" height="6" />
        </pattern>
      }
    >
      {bars.map((bar, i) => {
        const day = summary.days[i];
        if (day === undefined) return null;
        const last = bar.segments.length - 1;
        return (
          <g
            key={day.day}
            className="usage-bar"
            data-day={day.day}
            onMouseEnter={(event) => {
              show(event.currentTarget, dayCard(day));
            }}
            onMouseLeave={hide}
          >
            <rect
              className="usage-hit"
              x={bar.x}
              y={BOX.top}
              width={bar.width}
              height={BOX.height - BOX.top - BOX.bottom}
            />
            {bar.segments.map((s, j) => (
              <rect
                key={s.key}
                className={`usage-seg usage-key-${s.key}`}
                x={bar.x}
                y={s.y}
                width={bar.width}
                height={s.height}
                rx={j === last ? 3 : 1}
                {...(s.key === 'background' ? { fill: `url(#${hatch})` } : {})}
              />
            ))}
          </g>
        );
      })}
    </Chart>
  );
}

/** The frame both charts share: grid lines with their labels, and day labels under the bars. */
function Chart({
  summary,
  scale,
  tick,
  label,
  defs,
  children,
}: {
  summary: UsageSummary;
  scale: Scale;
  tick: (value: number) => string;
  label: string;
  defs?: ReactNode;
  children: ReactNode;
}) {
  const slot = (BOX.width - BOX.left) / Math.max(summary.days.length, 1);
  return (
    <svg
      className="usage-svg"
      viewBox={`0 0 ${String(BOX.width)} ${String(BOX.height)}`}
      role="img"
      aria-label={label}
    >
      {defs !== undefined && <defs>{defs}</defs>}
      {scale.ticks.map((t) => (
        <g key={t} className="usage-grid">
          <line x1={BOX.left} x2={BOX.width} y1={yOf(t, BOX, scale)} y2={yOf(t, BOX, scale)} />
          <text x={BOX.left - 6} y={yOf(t, BOX, scale) + 4} textAnchor="end">
            {tick(t)}
          </text>
        </g>
      ))}
      {children}
      {labelledDays(summary.days.length).map((i) => {
        const day = summary.days[i];
        if (day === undefined) return null;
        return (
          <text
            key={day.day}
            className="usage-day"
            x={BOX.left + i * slot + slot / 2}
            y={BOX.height - 6}
            textAnchor="middle"
          >
            {formatDay(day.day)}
          </text>
        );
      })}
    </svg>
  );
}
