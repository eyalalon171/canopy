import { describe, expect, it } from 'vitest';

import { httpsUrl, SessionLinks } from './session-links';

const ARTIFACT = 'https://claude.ai/artifact/Aj9RfEWHkR1iJCUf67o9Wx';
const artifact = { kind: 'artifact', title: 'Canopy e1 probe' } as const;

describe('SessionLinks', () => {
  const opened: string[] = [];
  const open = (url: string): Promise<void> => {
    opened.push(url);
    return Promise.resolve();
  };

  it('opens the latest address it holds for the session and kind the window names', async () => {
    opened.length = 0;
    const links = new SessionLinks();
    expect(links.record('s1', artifact, 'https://claude.ai/artifact/first')).toBe(true);
    expect(links.record('s1', artifact, ARTIFACT)).toBe(true);
    links.record('s2', artifact, 'https://claude.ai/artifact/other');
    expect(await links.open('s1', 'artifact', open)).toBe(true);
    expect(opened).toEqual([ARTIFACT]);
  });

  it('opens nothing for an unknown session or kind, names that are not strings, or an ended session', async () => {
    opened.length = 0;
    const links = new SessionLinks();
    links.record('s1', artifact, ARTIFACT);
    expect(await links.open('s9', 'artifact', open)).toBe(false);
    expect(await links.open('s1', 'pr', open)).toBe(false);
    expect(await links.open(ARTIFACT, 'artifact', open)).toBe(false);
    expect(await links.open({ sessionId: 's1' }, 'artifact', open)).toBe(false);
    expect(await links.open('s1', ['artifact'], open)).toBe(false);
    links.ended('s1');
    expect(await links.open('s1', 'artifact', open)).toBe(false);
    expect(opened).toEqual([]);
  });

  it('keeps only https, so http, file and javascript addresses are never opened', async () => {
    opened.length = 0;
    const links = new SessionLinks();
    expect(links.record('s1', artifact, 'http://claude.ai/artifact/x')).toBe(false);
    expect(links.record('s2', artifact, 'file:///etc/passwd')).toBe(false);
    expect(links.record('s3', artifact, 'javascript:alert(1)')).toBe(false);
    expect(links.record('s4', artifact, 'not a url')).toBe(false);
    for (const id of ['s1', 's2', 's3', 's4'])
      expect(await links.open(id, 'artifact', open)).toBe(false);
    expect(opened).toEqual([]);
    expect(httpsUrl(ARTIFACT)).toBe(ARTIFACT);
    expect(httpsUrl(undefined)).toBeUndefined();
  });

  it('says so when the browser fails', async () => {
    const links = new SessionLinks();
    links.record('s1', artifact, ARTIFACT);
    expect(await links.open('s1', 'artifact', () => Promise.reject(new Error('no browser')))).toBe(
      false,
    );
  });
});
