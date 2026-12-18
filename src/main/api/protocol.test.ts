import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { RepoPlan } from '../../shared/plan';
import type { DirectoryEntry } from './directory';
import {
  answerLine,
  askedFor,
  INVALID_PARAMS,
  INVALID_REQUEST,
  METHOD_NOT_FOUND,
  parametersHint,
  PARSE_ERROR,
  skillsInstructions,
  unknownArguments,
  type JsonRpcResponse,
} from './protocol';
import type { BatchModel } from './batch-tools';
import { readSkills } from '../workflow-plugin'; // T5-134
import { callTool, TOOLS, type ApiModel, type ApiRepo } from './tools';

const SESSIONS: DirectoryEntry[] = [
  {
    id: 'me',
    repoPath: '/w/canopy',
    folder: '/w/canopy-5.4',
    branch: 'sprint-5.4-session-api',
    item: { kind: 'sprint', id: '5.4' },
    name: 'canopy-5.4',
    label: 'Start sprint 5.4',
    state: 'working',
    startedAt: 1,
    pullRequest: { number: 40, kind: 'pr', url: 'https://example.test/pull/40' },
  },
  {
    id: 'other',
    repoPath: '/w/site',
    folder: '/w/site',
    branch: 'main',
    // Sprint 5.10: no label yet, so the sidebar's *Session 2*.
    number: 2,
    state: 'turn_ended',
    startedAt: 2,
  },
];

const REPOS: ApiRepo[] = [
  { name: 'canopy', path: '/w/canopy', plan: { kind: 'canopy', path: 'docs/roadmap.md' } },
  { name: 'site', path: '/w/site', plan: { kind: 'none' } },
  { name: 'twin', path: '/a/twin', plan: { kind: 'canopy', path: 'docs/roadmap.md' } },
  { name: 'twin', path: '/b/twin', plan: { kind: 'canopy', path: 'docs/roadmap.md' } },
  // Sprint 5.13: a repo with two plans, and one whose other plan is kept while its source is off.
  {
    name: 'two',
    path: '/w/two',
    plan: { kind: 'canopy', path: 'docs/roadmap.md' },
    morePlans: [{ path: 'ops/roadmap.md', key: 'ops' }],
  },
  {
    name: 'off',
    path: '/w/off',
    plan: { kind: 'none' },
    morePlans: [{ path: 'ops/roadmap.md', key: 'ops' }],
  },
];

const PLAN: RepoPlan = {
  kind: 'plan',
  path: 'docs/roadmap.md',
  repo: '/w/canopy',
  base: 'main',
  branches: [{ name: 'sprint-5.4-session-api', folder: '/w/canopy-5.4' }],
  phases: [],
  sprints: [
    {
      row: {
        id: '5.4',
        slug: 'session-api',
        phase: '5',
        status: { mark: 'in-progress', note: '' },
        notes: 'The session API',
        branch: 'sprint-5.4-session-api',
        line: 3,
      },
      change: 'changed',
      branches: ['sprint-5.4-session-api'],
    },
  ],
  tasks: [],
  deferred: [],
  changelog: [{ row: { date: '2026-12-09', title: 'x', items: [], line: 9 }, branches: [] }],
  problems: [],
};

/** What `message` was asked (sprint 5.6): main's rules answer it, tested in `messages/`. */
const sent: { caller: string; to: unknown; text: unknown }[] = [];

const model: ApiModel = {
  sessions: () => SESSIONS,
  closed: () => [
    {
      id: 'me',
      label: 'running, so not listed as closed',
      repoPath: '/w/canopy',
      folder: '/w/canopy-5.4',
    },
    {
      id: 'gone',
      name: 'canopy-5.3',
      label: 'Start sprint 5.3',
      repoPath: '/w/canopy',
      folder: '/w/canopy-5.3',
      branch: 'sprint-5.3-workflow-plugin',
    },
  ],
  message: (caller, to, text) => {
    sent.push({ caller, to, text });
    return Promise.resolve({
      kind: 'ok',
      value: { id: 'm1', to: String(to), status: 'delivered', detail: 'Delivered.' },
    });
  },
  repos: () => Promise.resolve(REPOS),
  plan: (path, key) =>
    Promise.resolve(
      path === '/w/two'
        ? { ...PLAN, repo: path, ...(key === undefined ? {} : { path: 'ops/roadmap.md', key }) }
        : path === '/w/canopy'
          ? PLAN
          : path === '/a/twin'
            ? { kind: 'missing', repo: path, path: 'docs/roadmap.md', reason: 'not there' }
            : undefined,
    ),
};

async function ask(message: unknown, caller = 'me'): Promise<JsonRpcResponse | undefined> {
  return answerLine(JSON.stringify(message), caller, model);
}

async function call(
  name: string,
  args: unknown = {},
  caller = 'me',
): Promise<{ text: string; isError?: boolean }> {
  const response = await ask(
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    caller,
  );
  if (response === undefined || !('result' in response)) throw new Error('no result');
  const result = response.result as { content: { text: string }[]; isError?: boolean };
  return { text: result.content[0]?.text ?? '', ...(result.isError ? { isError: true } : {}) };
}

describe('answerLine: MCP', () => {
  it('initializes with the revision the client asked for, and tools only', async () => {
    const response = await ask({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'claude-code' },
      },
    });
    expect(response).toMatchObject({
      id: 0,
      result: {
        protocolVersion: '2025-11-25',
        capabilities: { tools: {} },
        serverInfo: { name: 'canopy' },
      },
    });
  });

  it('names every tool but the three read ones in its instructions (CLAUDE.md, sprint 5.17 retro; 5.18)', async () => {
    const response = await ask({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'claude-code' },
      },
    });
    const instructions = (response as { result: { instructions: string } }).result.instructions;
    const named = TOOLS.map((t) => t.name).filter(
      (n) => !['sessions', 'repos', 'plan'].includes(n),
    );
    expect(named.filter((n) => !instructions.includes(`\`${n}\``))).toEqual([]);
    // Sprint 5.24 (P4): `train` `adopt` is an ask, though `train` is allowed.
    expect(instructions).toMatch(
      /asks the user to adopt[^.]*\(`adopt`[^)]*\): that waits for the user's Confirm/,
    );
    // Sprint 7.6 (P6): a semi-auto batch's lead's asks run with no Confirm; a start, the merge and others' still wait.
    expect(instructions).toContain('in a semi-auto batch its lead');
    expect(instructions).toContain("the merge and any other session's ask still wait");
  });

  it("lists the plugin's skills, read from its SKILL.md files, in every session's instructions (T5-134, #223)", async () => {
    const skills = readSkills(join(__dirname, '..', '..', '..', 'plugin'));
    expect(skills.length).toBeGreaterThan(0);
    const opened = async (caller: string) => {
      const response = await answerLine(
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
        caller,
        {
          ...model,
          sessions: () => [
            ...SESSIONS,
            {
              id: 'canopy',
              repoPath: '/d',
              folder: '/d',
              branch: undefined,
              name: 'Canopy',
              state: 'idle',
              startedAt: 3,
              canopy: true,
            },
          ],
        },
        skills,
      );
      return (response as { result: { instructions: string } }).result.instructions;
    };
    for (const instructions of [await opened('me'), await opened('canopy')]) {
      expect(instructions.endsWith(skillsInstructions(skills))).toBe(true);
      for (const skill of skills) expect(instructions).toContain(`\`/canopy:${skill.name}\``);
    }
    const list = skillsInstructions(skills);
    expect(list).toContain(
      '`/canopy:plan-init` (first command only): Start a plan for a repo that has none;',
    );
    expect(list).toContain('`/canopy:task`: Add, start, update, finish or list one-off tasks');
    expect(list).toContain('never from a `message` to a running session');
    expect(skillsInstructions([])).toBe('');
  });

  it('answers no notification, and pings', async () => {
    expect(await ask({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeUndefined();
    expect(await ask({ jsonrpc: '2.0', id: 'p', method: 'ping' })).toEqual({
      jsonrpc: '2.0',
      id: 'p',
      result: {},
    });
  });

  it('lists three read-only tools, then message (sprint 5.6), the batch tools (sprint 5.7; train, 5.18) and the action tools (sprint 5.11)', async () => {
    const response = await ask({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (response as { result: { tools: { name: string; annotations: unknown }[] } })
      .result.tools;
    expect(tools.map((t) => t.name)).toEqual([
      'sessions',
      'repos',
      'plan',
      'message',
      'batch',
      'gate',
      'merge_after',
      'train',
      'merge', // sprint 7.4, P7
      'propose', // sprint 7.4, P5
      'start_session',
      'start_sessions',
      'remove_worktree',
      'remove_worktrees',
      'end_session',
      'end_sessions',
      'show',
      'rename_session',
    ]);
    const readOnly = ['sessions', 'repos', 'plan', 'batch'];
    const destructive = ['remove_worktree', 'remove_worktrees', 'end_session', 'end_sessions'];
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject(
        readOnly.includes(tool.name)
          ? { readOnlyHint: true }
          : { readOnlyHint: false, destructiveHint: destructive.includes(tool.name) },
      );
    }
  });

  it('answers a malformed line with an error, and the next request as usual', async () => {
    expect(await answerLine('{not json', 'me', model)).toMatchObject({
      id: null,
      error: { code: PARSE_ERROR },
    });
    expect(await ask({ id: 3, method: 'ping' })).toMatchObject({
      id: 3,
      error: { code: INVALID_REQUEST },
    });
    expect(await ask([1, 2])).toMatchObject({ error: { code: INVALID_REQUEST } });
    expect(await ask({ jsonrpc: '2.0', id: 4, method: 'resources/list' })).toMatchObject({
      error: { code: METHOD_NOT_FOUND },
    });
    expect(await ask({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: {} })).toMatchObject({
      error: { code: INVALID_PARAMS },
    });
    expect(await ask({ jsonrpc: '2.0', id: 6, method: 'ping' })).toMatchObject({ result: {} });
  });
});

describe('the read tools', () => {
  it("sessions: every running session with its repo's name, folder, branch, item, light and PR; the caller marked", async () => {
    const answer = JSON.parse((await call('sessions')).text) as {
      sessions: unknown[];
      closed?: unknown[];
    };
    // Sprint 5.6: the saved sessions not running, after the running ones, so a message can name one.
    expect(answer.closed).toEqual([
      {
        id: 'gone',
        closed: true,
        name: 'canopy-5.3',
        label: 'Start sprint 5.3',
        repo: 'canopy',
        repoFolder: '/w/canopy',
        folder: '/w/canopy-5.3',
        branch: 'sprint-5.3-workflow-plugin',
      },
    ]);
    expect(answer.sessions).toEqual([
      {
        id: 'me',
        you: true,
        name: 'canopy-5.4',
        label: 'Start sprint 5.4',
        repo: 'canopy',
        repoFolder: '/w/canopy',
        folder: '/w/canopy-5.4',
        branch: 'sprint-5.4-session-api',
        item: { kind: 'sprint', id: '5.4' },
        light: 'working',
        pullRequest: { number: 40, kind: 'pr', url: 'https://example.test/pull/40' },
      },
      {
        id: 'other',
        name: 'Session 2',
        repo: 'site',
        repoFolder: '/w/site',
        folder: '/w/site',
        branch: 'main',
        // T2-30: a turn that ended is *finished* until the window says the user looked.
        light: 'finished',
      },
    ]);
    const asOther = JSON.parse((await call('sessions', {}, 'other')).text) as {
      sessions: { id: string; you?: true }[];
    };
    expect(asOther.sessions.filter((s) => s.you).map((s) => s.id)).toEqual(['other']);
  });

  it("sessions: an item of a repo's other plan carries its key (sprint 5.13)", async () => {
    const keyed: DirectoryEntry = {
      id: 'ops',
      repoPath: '/w/two',
      folder: '/w/two-ops-1.2',
      branch: 'sprint-ops-1.2-restore-drill',
      item: { kind: 'sprint', id: '1.2', key: 'ops' },
      name: 'two-ops-1.2',
      state: 'working',
      startedAt: 3,
    };
    const answer = await callTool({ ...model, sessions: () => [keyed] }, 'ops', 'sessions', {});
    if (answer.kind !== 'ok') throw new Error('refused');
    expect((answer.value as { sessions: unknown[] }).sessions[0]).toMatchObject({
      name: 'two-ops-1.2',
      item: { kind: 'sprint', id: '1.2', key: 'ops' },
    });
  });

  it("sessions: the light in the window's words, idle, finished or seen, from what the window reported (T2-30)", async () => {
    const at = (
      id: string,
      state: DirectoryEntry['state'],
      windowLight?: 'idle' | 'finished' | 'seen',
    ) => ({
      id,
      repoPath: '/w/site',
      folder: '/w/site',
      branch: 'main',
      state,
      startedAt: 1,
      ...(windowLight === undefined ? {} : { windowLight }),
    });
    const sessions: DirectoryEntry[] = [
      at('new', 'idle'),
      at('reopened', 'idle', 'seen'),
      at('unlooked', 'turn_ended'),
      at('looked', 'turn_ended', 'seen'),
      at('asking', 'needs_you'),
    ];
    const answer = await callTool({ ...model, sessions: () => sessions }, 'new', 'sessions', {});
    if (answer.kind !== 'ok') throw new Error('refused');
    const lights = (answer.value as { sessions: { id: string; light: string }[] }).sessions;
    expect(lights.map((s) => [s.id, s.light])).toEqual([
      ['new', 'idle'],
      ['reopened', 'seen'],
      ['unlooked', 'finished'],
      ['looked', 'seen'],
      ['asking', 'needs you'],
    ]);
  });

  it("sessions: each repo's lead marked `lead`, running or closed, with no batch branch needed (T5-100)", async () => {
    const at = (id: string, repoPath: string): DirectoryEntry => ({
      id,
      repoPath,
      folder: repoPath,
      branch: 'main',
      state: 'idle',
      startedAt: 1,
    });
    const leads: Record<string, string> = { '/w/site': 'lead', '/w/two': 'gone' };
    const batch = { leadOf: (repoPath: string) => ({ id: leads[repoPath] ?? '-' }) };
    const answer = await callTool(
      {
        ...model,
        sessions: () => [at('lead', '/w/site'), at('worker', '/w/site')],
        closed: () => [{ id: 'gone', label: 'closed lead', repoPath: '/w/two', folder: '/w/two' }],
        batch: () => batch as unknown as BatchModel,
      },
      'worker',
      'sessions',
      {},
    );
    if (answer.kind !== 'ok') throw new Error('refused');
    const value = answer.value as {
      sessions: { id: string; lead?: true }[];
      closed: { id: string; lead?: true }[];
    };
    expect(value.sessions.map((s) => [s.id, s.lead])).toEqual([
      ['lead', true],
      ['worker', undefined],
    ]);
    expect(value.closed.map((s) => [s.id, s.lead])).toEqual([['gone', true]]);
  });

  it('repos: each known repo, and whether its plan is read', async () => {
    const answer = JSON.parse((await call('repos')).text) as { repos: unknown[] };
    expect(answer.repos[0]).toEqual({
      name: 'canopy',
      folder: '/w/canopy',
      plan: { source: 'canopy', path: 'docs/roadmap.md' },
    });
    expect(answer.repos[1]).toEqual({ name: 'site', folder: '/w/site', plan: { source: 'none' } });
    // Sprint 5.13: a repo's other plans with their keys, while its source is on.
    expect(answer.repos[4]).toEqual({
      name: 'two',
      folder: '/w/two',
      plan: { source: 'canopy', path: 'docs/roadmap.md' },
      morePlans: [{ path: 'ops/roadmap.md', key: 'ops' }],
    });
    expect(answer.repos[5]).toEqual({ name: 'off', folder: '/w/off', plan: { source: 'none' } });
  });

  it('plan: a repo with several plans gives its first, or the one a key names, and lists them all (sprint 5.13)', async () => {
    const plans = [{ path: 'docs/roadmap.md' }, { path: 'ops/roadmap.md', key: 'ops' }];
    const first = JSON.parse((await call('plan', { repo: 'two' })).text) as Record<string, unknown>;
    expect(first).toMatchObject({ kind: 'plan', repo: 'two', path: 'docs/roadmap.md', plans });
    expect(first).not.toHaveProperty('key');
    const ops = JSON.parse((await call('plan', { repo: 'two', key: 'ops' })).text) as Record<
      string,
      unknown
    >;
    expect(ops).toMatchObject({
      kind: 'plan',
      repo: 'two',
      path: 'ops/roadmap.md',
      key: 'ops',
      plans,
    });
    expect((await call('plan', { repo: 'two', key: 'web' })).text).toBe(
      'two has no plan with key web: its keys are ops.',
    );
    expect((await call('plan', { repo: 'canopy', key: 'ops' })).text).toMatch(/has one plan/);
    expect(await call('plan', { repo: 'two', key: 3 })).toMatchObject({ isError: true });
    // A repo with one plan answers as before, with no list.
    expect(JSON.parse((await call('plan', { repo: 'canopy' })).text)).not.toHaveProperty('plans');
  });

  it("plan: any known repo's plan by name or folder, as Plans shows it, without the Changelog", async () => {
    for (const repo of ['canopy', '/w/canopy']) {
      const answer = JSON.parse((await call('plan', { repo })).text) as Record<string, unknown>;
      expect(answer).toMatchObject({ kind: 'plan', repo: 'canopy', base: 'main' });
      expect(answer['sprints']).toEqual(PLAN.sprints);
      expect(answer).not.toHaveProperty('changelog');
    }
    // 7.7, P4: a sprint's steps are Fly's rail's; the tool leaves them out, and keeps the rest of its progress.
    const withSteps = PLAN.sprints.map((s) => ({
      ...s,
      row: {
        ...s.row,
        progress: {
          done: 1,
          total: 2,
          steps: [
            { text: 'P1', done: true },
            { text: 'P2', done: false },
          ],
        },
      },
    }));
    const stepped: ApiModel = {
      ...model,
      plan: () => Promise.resolve({ ...PLAN, sprints: withSteps }),
    };
    const response = await answerLine(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'plan', arguments: { repo: 'canopy' } },
      }),
      'me',
      stepped,
    );
    const result = (response as { result: { content: { text: string }[] } }).result;
    const answer = JSON.parse(result.content[0]?.text ?? '') as {
      sprints: { row: { progress: unknown } }[];
    };
    expect(answer.sprints[0]?.row.progress).toEqual({ done: 1, total: 2 });
    expect(JSON.parse((await call('plan', { repo: '/a/twin' })).text)).toEqual({
      repo: 'twin',
      missing: 'docs/roadmap.md',
      reason: 'not there',
    });
  });

  it('plan: a repo with no plan source is an answer, not an error (T7-60)', async () => {
    const answer = await call('plan', { repo: 'site' });
    expect(answer.isError).toBeUndefined();
    expect(JSON.parse(answer.text)).toEqual({
      repo: 'site',
      plan: { source: 'none' },
      reason: "site has no plan source on: the user turns it on in Canopy's Settings.",
    });
  });

  it('plan: refuses a repo it can’t name, or one named twice, with the reason', async () => {
    expect(await call('plan', { repo: 'nope' })).toEqual({
      text: "Canopy doesn't know a repo named nope. The repos tool lists the ones it knows.",
      isError: true,
    });
    expect((await call('plan', { repo: 'twin' })).text).toMatch(/More than one repo is named twin/);
    expect(await call('plan', {})).toMatchObject({ isError: true });
    expect((await call('plan', { repo: '/b/twin' })).text).toMatch(/couldn't be read/);
  });

  it('refuses a tool it doesn’t have, and never one that reads a path it’s given', async () => {
    expect(await call('read_file', { path: '/etc/hosts' })).toEqual({
      text: 'Canopy has no tool named read_file.',
      isError: true,
    });
  });

  it('answers a tool that fails with the reason, not a broken connection', async () => {
    const failing: ApiModel = { ...model, repos: () => Promise.reject(new Error('disk gone')) };
    const response = await answerLine(
      JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'repos' } }),
      'me',
      failing,
    );
    expect(response).toMatchObject({
      result: { isError: true, content: [{ text: "Canopy couldn't answer: disk gone" }] },
    });
  });
});

describe('message (sprint 5.6)', () => {
  it("hands the caller, receiver and text to main's rules, and returns their answer", async () => {
    sent.length = 0;
    const answer = await call('message', { to: 'canopy-5.3', text: 'T5-5 merged' });
    expect(sent).toEqual([{ caller: 'me', to: 'canopy-5.3', text: 'T5-5 merged' }]);
    expect(answer.isError).toBeUndefined();
    expect(JSON.parse(answer.text)).toMatchObject({ status: 'delivered', to: 'canopy-5.3' });
  });
});

// T5-96: a session keeps the schema it first loaded of each tool (the task's trial on Claude Code 2.1.346), so a
// session started before Canopy's tools changed calls them as they were.
describe("a call made from an old copy of a tool's schema (T5-96)", () => {
  const train = TOOLS.find((t) => t.name === 'train');
  if (train === undefined) throw new Error('no train tool');

  it("refuses an argument the tool doesn't take, before it runs, with its parameters now", async () => {
    sent.length = 0;
    const answer = await call('message', { to: 'canopy-5.3', text: 'hi', body: 'hi' });
    expect(sent).toEqual([]);
    expect(answer).toEqual({
      text:
        "`message` doesn't take `body`. `message`'s parameters now: `to`, `text`; required: `to`, `text`. A copy " +
        "of its schema loaded earlier in a conversation stays as it was, even through ToolSearch, once Canopy's " +
        'tools change: call it with these.',
      isError: true,
    });
  });

  it("adds the parameters, each enum's values with it, to a refusal that asks for one the call didn't send", async () => {
    const answer = await call('plan', {});
    expect(answer.isError).toBe(true);
    expect(answer.text).toMatch(
      /^Name a repo: `repo`, its name or folder\. `plan`'s parameters now: `repo`, `key`/,
    );
    expect(parametersHint(train)).toMatch(
      /^`train`'s parameters now: `action` \(read, build, drop, own, adopt\), `branches`, `branch`, `boundary`,/,
    );
  });

  it("T5-86's case: `adopt` refused for its `boundary`, which the caller's copy didn't name, names every parameter", async () => {
    const lead: ApiModel = {
      ...model,
      batch: () => ({ coordinatorOf: () => 'me' }) as unknown as BatchModel,
      actions: () => ({ asks: {} }) as unknown as ReturnType<NonNullable<ApiModel['actions']>>,
    };
    const response = await answerLine(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'train', arguments: { action: 'adopt', branch: '5.7', reason: 'Owns x' } },
      }),
      'me',
      lead,
    );
    const text = (response as { result: { content: { text: string }[] } }).result.content[0]?.text;
    expect(text).toMatch(
      /^Write the branch's boundary: `boundary`,.* `train`'s parameters now: .*`boundary`/,
    );
  });

  it('adds nothing to a refusal that asks for no parameter, or for one the call sent', async () => {
    expect(askedFor(train, { action: 'drop' }, "Canopy's batch isn't running.")).toEqual([]);
    expect(askedFor(train, { action: 'drop', branch: 'x' }, '`branch` x is no branch.')).toEqual(
      [],
    );
    expect(askedFor(train, { action: 'adopt', branch: 'x' }, 'Write `boundary`.')).toEqual([
      'boundary',
    ]);
    const answer = await call('plan', { repo: 'nope' });
    expect(answer.text).toBe(
      "Canopy doesn't know a repo named nope. The repos tool lists the ones it knows.",
    );
  });

  it("names unknown arguments only, and passes a call that sends none, a tool's whole schema", () => {
    expect(unknownArguments(train, { action: 'adopt', reason: 'r', why: 'w' })).toEqual(['why']);
    expect(unknownArguments(train, {})).toEqual([]);
  });
});
