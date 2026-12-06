import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { userDataFolder } from './app-data';

const appData = join('/', 'home', 'someone', '.config');

describe('userDataFolder', () => {
  it('keeps Electron’s own folder (Canopy) when packaged', () => {
    expect(userDataFolder({}, true, appData)).toBeUndefined();
  });

  it('keeps an unpackaged run in canopy-dev, apart from a packaged Canopy', () => {
    expect(userDataFolder({}, false, appData)).toBe(join(appData, 'canopy-dev'));
  });

  it('lets CANOPY_USER_DATA_DIR win, packaged or not', () => {
    const env = { CANOPY_USER_DATA_DIR: '/tmp/canopy-test' };
    expect(userDataFolder(env, true, appData)).toBe('/tmp/canopy-test');
    expect(userDataFolder(env, false, appData)).toBe('/tmp/canopy-test');
  });

  it('ignores an empty CANOPY_USER_DATA_DIR', () => {
    const env = { CANOPY_USER_DATA_DIR: '' };
    expect(userDataFolder(env, true, appData)).toBeUndefined();
    expect(userDataFolder(env, false, appData)).toBe(join(appData, 'canopy-dev'));
  });
});
