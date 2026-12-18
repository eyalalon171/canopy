// The guard for the class `sender-name` (T7-53, the follow-ups brief): it reads the source text of main, the preload,
// the window and the shared code, so it runs with the Node code.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * A message's sender was named seven times in seven ways (T7-8, T7-12, T5-110, T5-111, T7-27, T5-130, T7-31): each
 * place that showed it mapped the wrapper's plain handle back by a rule of its own. Since T7-53 one function names
 * it, the shared `senderName`, and these checks keep a second rule from coming back.
 */
const SRC = join(import.meta.dirname, '..', '..');
const HOME = 'shared/message-sender.ts';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : sources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

const FILES = new Map(
  sources(SRC).map((path) => [
    relative(SRC, path).split('\\').join('/'),
    readFileSync(path, 'utf8'),
  ]),
);

/** The files, apart from the shared module, whose text matches `pattern`. */
function outside(pattern: RegExp): string[] {
  return [...FILES]
    .filter(([file, text]) => file !== HOME && pattern.test(text))
    .map(([file]) => file);
}

describe("a message's sender is named only by the shared senderName (T7-53)", () => {
  it('reads the source it checks', () => {
    expect(FILES.has(HOME)).toBe(true);
    expect(FILES.has('main/fly/feed.ts')).toBe(true);
    expect(FILES.has('renderer/src/FlyHud.tsx')).toBe(true);
  });

  it("spells the app's name as a sender once, the shared APP_NAME", () => {
    expect(outside(/['"`]the Canopy app['"`]/)).toEqual([]);
  });

  it("maps a handle back by the wrapper's plain form only there: no other file calls wrapperName", () => {
    expect(outside(/\bwrapperName\(/)).toEqual([]);
  });

  it("makes a plain name only where it names a wrapper's sender or a session for -n, each with its own reason", () => {
    expect(outside(/\[\^A-Za-z0-9\._-\]\+/).sort()).toEqual([
      // The Claude adapter's own copy, which writes the wrapper; `inbox.test.ts` holds it to `wrapperName`.
      'main/agents/claude/inbox.ts',
      // A session's `-n` name, built from a repo and an item: not a sender.
      'main/api/session-api.ts',
    ]);
  });

  it("names a turn's sender through senderName where one is shown: Fly's feed, HUD and pop-out, Activity", () => {
    for (const file of [
      'main/fly/feed.ts',
      'main/messages/center.ts',
      'renderer/src/activity-view.ts',
      'renderer/src/FlyHud.tsx',
      'renderer/src/FlyOverview.tsx',
    ]) {
      expect(FILES.get(file), file).toMatch(/\bsenderName\(/);
    }
  });
});
