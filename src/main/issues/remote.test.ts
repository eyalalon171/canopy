import { describe, expect, it } from 'vitest';

import { cliForHost, parseRemote, suggestedHost } from './remote';

describe('parseRemote', () => {
  it('reads GitHub remotes in each form git writes them', () => {
    for (const url of [
      'git@github.com:owner/repo.git',
      'https://github.com/owner/repo.git',
      'https://github.com/owner/repo',
      'ssh://git@github.com/owner/repo.git',
      'https://user@github.com/owner/repo/',
    ])
      expect(parseRemote(url), url).toEqual({
        host: 'github.com',
        path: 'owner/repo',
        cli: 'gh',
        repoUrl: 'https://github.com/owner/repo',
      });
  });

  it('reads gitlab.com with subgroups', () => {
    expect(parseRemote('git@gitlab.com:group/sub/repo.git')).toEqual({
      host: 'gitlab.com',
      path: 'group/sub/repo',
      cli: 'glab',
      repoUrl: 'https://gitlab.com/group/sub/repo',
    });
  });

  it('reads a self-hosted GitLab over SSH on its own port as https on the host (P1 trial)', () => {
    expect(parseRemote('ssh://git@git.example.com:2222/team/repo.git')).toEqual({
      host: 'git.example.com',
      path: 'team/repo',
      cli: 'glab',
      repoUrl: 'https://git.example.com/team/repo',
    });
    expect(parseRemote('https://Git.Example.com:8443/team/repo.git')?.repoUrl).toBe(
      'https://git.example.com/team/repo',
    );
  });

  it('names nothing for local paths, one-segment paths and odd text', () => {
    for (const url of [
      '',
      '/Users/someone/repo.git',
      '../repo',
      'file:///tmp/repo.git',
      'https://github.com/repo',
      'https://github.com/owner/../repo',
      'https://github.com/owner/-repo',
      'https://github.com/owner/re po',
      'git@github.com:owner/repo.git\n--upload-pack=x',
      'https://localhost/owner/repo',
      'git@-x.com:owner/repo',
    ])
      expect(parseRemote(url), url).toBeUndefined();
  });
});

describe('the host', () => {
  it('reads github.com with gh, and every other host with glab (maintainer, 2026-12-09)', () => {
    expect(cliForHost('github.com')).toBe('gh');
    expect(cliForHost('gitlab.com')).toBe('glab');
    expect(cliForHost('git.example.com')).toBe('glab');
  });

  it('suggests Issues only for GitHub and gitlab.com', () => {
    expect(suggestedHost('github.com')).toBe(true);
    expect(suggestedHost('gitlab.com')).toBe(true);
    expect(suggestedHost('git.example.com')).toBe(false);
  });
});
