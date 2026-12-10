/**
 * The window's light for each running session at rest, told to main for the session API (T2-30): only the window knows
 * whether the user looked at a turn that ended, so the sessions tool learns *finished* and *seen* from here.
 *
 * Each report carries main's state the light was worked out from; main keeps it only while that state holds. The
 * window sends a session's report when it changes, and again after main refused it (its state had moved on).
 */
import { useEffect, useRef } from 'react';

import type { RestingLight, SessionState } from '../../shared/api';
import { isRunning, lightOf, type SessionEntry } from './model';

export interface LightReport {
  readonly sessionId: string;
  /** Main's state, as the window last heard it: `idle` until main reports a change, as main starts every session so. */
  readonly state: SessionState;
  readonly light: RestingLight;
}

function resting(light: ReturnType<typeof lightOf>): RestingLight | undefined {
  return light === 'idle' || light === 'finished' || light === 'seen' ? light : undefined;
}

/** What each running session's light at rest is now; a session that isn't at rest has none. */
export function lightReports(sessions: readonly SessionEntry[]): readonly LightReport[] {
  return sessions.flatMap((entry) => {
    if (entry.id === undefined || !isRunning(entry)) return [];
    const light = resting(lightOf(entry));
    return light === undefined
      ? []
      : [{ sessionId: entry.id, state: entry.state ?? 'idle', light }];
  });
}

function keyOf(report: LightReport): string {
  return `${report.state}:${report.light}`;
}

/**
 * The reports to send now, given what was last sent for each session (`sent`, by session id), which it updates: a
 * session's report goes when it differs from the last one, and a session that left its rest or ended is forgotten, so
 * its next rest is reported even when it looks the same.
 */
export function reportsToSend(
  sessions: readonly SessionEntry[],
  sent: Map<string, string>,
): readonly LightReport[] {
  const now = lightReports(sessions);
  const ids = new Set(now.map((r) => r.sessionId));
  for (const id of [...sent.keys()]) if (!ids.has(id)) sent.delete(id);
  return now.filter((report) => {
    const key = keyOf(report);
    if (sent.get(report.sessionId) === key) return false;
    sent.set(report.sessionId, key);
    return true;
  });
}

/** Tells main each running session's light at rest as it changes (T2-30). */
export function useLightReports(sessions: readonly SessionEntry[]): void {
  const sent = useRef(new Map<string, string>());
  useEffect(() => {
    for (const report of reportsToSend(sessions, sent.current)) {
      const key = keyOf(report);
      void window.canopy.reportLight(report.sessionId, report.state, report.light).then((kept) => {
        // Refused: main's state moved on. Forget it, so the light the next state gives is sent even if the same.
        if (!kept && sent.current.get(report.sessionId) === key)
          sent.current.delete(report.sessionId);
      });
    }
  }, [sessions]);
}
