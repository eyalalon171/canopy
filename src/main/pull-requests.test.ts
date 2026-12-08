import { describe, expect, it } from 'vitest';

import { PullRequestLinks } from './pull-requests';

const PR = 'https://github.com/eyalalon171/canopy/pull/29';

describe('PullRequestLinks', () => {
  const opened: string[] = [];
  const open = (url: string): Promise<void> => {
    opened.push(url);
    return Promise.resolve();
  };

  it('opens the address it holds for the session the window names', async () => {
    opened.length = 0;
    const links = new PullRequestLinks();
    links.record('s1', PR);
    links.record('s2', 'https://gitlab.example.com/a/b/-/merge_requests/8');
    expect(await links.open('s1', open)).toBe(true);
    expect(opened).toEqual([PR]);
  });

  it('opens nothing for an unknown session, a name that is not a string, or a PR that has gone', async () => {
    opened.length = 0;
    const links = new PullRequestLinks();
    links.record('s1', PR);
    expect(await links.open('s9', open)).toBe(false);
    expect(await links.open(PR, open)).toBe(false);
    expect(await links.open({ sessionId: 's1' }, open)).toBe(false);
    links.record('s1', undefined);
    expect(await links.open('s1', open)).toBe(false);
    links.record('s1', PR);
    links.ended('s1');
    expect(await links.open('s1', open)).toBe(false);
    expect(opened).toEqual([]);
  });

  it('opens only http and https, checked again in main', async () => {
    opened.length = 0;
    const links = new PullRequestLinks();
    links.record('s1', 'file:///etc/passwd');
    links.record('s2', 'javascript:alert(1)');
    expect(await links.open('s1', open)).toBe(false);
    expect(await links.open('s2', open)).toBe(false);
    expect(opened).toEqual([]);
  });

  it('says so when the browser fails', async () => {
    const links = new PullRequestLinks();
    links.record('s1', PR);
    expect(await links.open('s1', () => Promise.reject(new Error('no browser')))).toBe(false);
  });
});
