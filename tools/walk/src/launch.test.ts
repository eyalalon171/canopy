import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkDataFolder,
  defaultApp,
  launchEnv,
  readServer,
  ROUTES,
  temporaryRoots,
  type WindowReader,
} from './launch.ts';

describe('the read server (P2)', () => {
  const reader: WindowReader = {
    sessions: () =>
      Promise.resolve([
        { key: 's1', repo: 'birch', label: 'Session 1', light: 'idle', selected: true, title: '' },
      ]),
    text: (selector) =>
      Promise.resolve([{ text: `matched ${selector}`, attributes: { class: 'x' } }]),
    screenshot: () => Promise.resolve(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  };
  const server = readServer(reader);
  let base = '';
  beforeAll(async () => {
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });
  afterAll(() => {
    server.close();
  });

  it('has three routes, each a read', () => {
    expect([...ROUTES]).toEqual(['/sessions', '/text', '/screenshot']);
  });

  it('answers each read', async () => {
    expect(await (await fetch(`${base}/sessions`)).json()).toEqual([
      { key: 's1', repo: 'birch', label: 'Session 1', light: 'idle', selected: true, title: '' },
    ]);
    expect(await (await fetch(`${base}/text?selector=.fly-row`)).json()).toEqual([
      { text: 'matched .fly-row', attributes: { class: 'x' } },
    ]);
    const shot = await fetch(`${base}/screenshot`);
    expect(shot.headers.get('content-type')).toBe('image/png');
    expect(
      Buffer.from(await shot.arrayBuffer())
        .subarray(1, 4)
        .toString(),
    ).toBe('PNG');
    expect((await fetch(`${base}/text`)).status).toBe(400);
  });

  it('has no route that clicks, types, presses a key or evaluates, and takes no other method', async () => {
    for (const path of ['/click', '/type', '/press', '/key', '/evaluate', '/eval', '/'])
      expect((await fetch(`${base}${path}`)).status).toBe(404);
    for (const method of ['POST', 'PUT', 'DELETE'])
      expect((await fetch(`${base}/sessions`, { method })).status).toBe(405);
  });
});

describe('the data folder (P1)', () => {
  const roots = temporaryRoots();
  let inside = '';
  beforeAll(() => {
    inside = mkdtempSync(join(tmpdir(), 'walk-'));
  });
  afterAll(() => {
    rmSync(inside, { recursive: true, force: true });
  });

  it('takes a folder inside the system temporary folder, made or not yet', () => {
    expect(checkDataFolder(inside, roots).endsWith(inside.split('/').pop() ?? '')).toBe(true);
    expect(() => checkDataFolder(join(inside, 'd1'), roots)).not.toThrow();
  });

  it('refuses one outside it: the maintainer data, the home folder, the temporary folder itself, a .. escape', () => {
    for (const folder of [
      join(homedir(), 'Library', 'Application Support', 'canopy-dev'),
      homedir(),
      tmpdir(),
      join(inside, '..', '..', '..', 'elsewhere'),
    ])
      expect(() => checkDataFolder(folder, roots), folder).toThrow(/refused/);
  });

  it("refuses one too long for Canopy's hook socket", () => {
    expect(() => checkDataFolder(join(inside, 'x'.repeat(90)), roots)).toThrow(/too long/);
  });
});

describe('the launch environment (P1)', () => {
  it('keeps none of the session variables and names the data folder', () => {
    const env = launchEnv(
      {
        PATH: '/usr/bin',
        HOME: '/home/u',
        ELECTRON_RENDERER_URL: 'http://localhost:5173',
        ELECTRON_RUN_AS_NODE: '1',
        CANOPY_API_SECRET: 'secret',
        CANOPY_API_SOCKET: '/tmp/s',
        CANOPY_SESSION: 's1',
        CANOPY_HIDE_WINDOW: '1',
        CANOPY_USER_DATA_DIR: '/elsewhere',
        CLAUDECODE: '1',
        CLAUDE_CODE_ENABLE_TODO_TOOLS: '1',
        CLAUDE_CODE_MESSAGING_TOKEN: 't',
        CLAUDE_PID: '9',
        CLAUDE_CONFIG_DIR: '/home/u/.claude-x',
        UNSET: undefined,
      },
      '/tmp/d1',
    );
    expect(env).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/u',
      CLAUDE_CONFIG_DIR: '/home/u/.claude-x',
      CANOPY_USER_DATA_DIR: '/tmp/d1',
    });
  });

  it('defaults the app to the pnpm dist build for this machine', () => {
    expect(defaultApp('/r/dist', 'darwin', 'arm64')).toBe(
      '/r/dist/mac-arm64/Canopy.app/Contents/MacOS/Canopy',
    );
    expect(defaultApp('/r/dist', 'darwin', 'x64')).toBe(
      '/r/dist/mac/Canopy.app/Contents/MacOS/Canopy',
    );
    expect(defaultApp('/r/dist', 'linux', 'x64')).toBe('/r/dist/linux-unpacked/canopy');
  });
});
