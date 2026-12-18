import { describe, expect, it } from 'vitest';

import { flyAccelerator, flyKeyLabel, isFlyKey, type FlyKeyInput } from './fly-key';

const press = (fields: Partial<FlyKeyInput>): FlyKeyInput => ({
  type: 'keyDown',
  key: 'F',
  code: 'KeyF',
  meta: false,
  control: false,
  alt: false,
  shift: true,
  isAutoRepeat: false,
  ...fields,
});

describe("Fly's key (T7-59)", () => {
  it('is ⌘⇧F on macOS and Ctrl+Shift+F elsewhere', () => {
    expect(flyAccelerator(true)).toBe('Cmd+Shift+F');
    expect(flyAccelerator(false)).toBe('Ctrl+Shift+F');
    expect(flyKeyLabel(true)).toBe('⌘⇧F');
    expect(flyKeyLabel(false)).toBe('Ctrl+Shift+F');
  });

  it('matches ⌘⇧F on macOS by its key or its code, and nothing near it', () => {
    expect(isFlyKey(press({ meta: true }), true)).toBe(true);
    expect(isFlyKey(press({ meta: true, key: 'f' }), true)).toBe(true);
    // Another layout's letter on the F key, or an F elsewhere.
    expect(isFlyKey(press({ meta: true, key: 'u' }), true)).toBe(true);
    expect(isFlyKey(press({ meta: true, code: '' }), true)).toBe(true);
    expect(isFlyKey(press({ meta: true, shift: false, key: 'f' }), true)).toBe(false); // ⌘F
    expect(isFlyKey(press({ control: true }), true)).toBe(false);
    expect(isFlyKey(press({ meta: true, control: true }), true)).toBe(false); // full screen's ⌃⌘F, with Shift
    expect(isFlyKey(press({ meta: true, alt: true }), true)).toBe(false);
    expect(isFlyKey(press({ meta: true, key: 'g', code: 'KeyG' }), true)).toBe(false);
  });

  it('matches Ctrl+Shift+F on Linux, never Ctrl+F, which is the shell’s', () => {
    expect(isFlyKey(press({ control: true }), false)).toBe(true);
    expect(isFlyKey(press({ control: true, shift: false, key: 'f' }), false)).toBe(false);
    expect(isFlyKey(press({ meta: true }), false)).toBe(false);
    expect(isFlyKey(press({ control: true, meta: true }), false)).toBe(false);
  });

  it('leaves key-ups and repeats alone, so one press toggles once', () => {
    expect(isFlyKey(press({ meta: true, type: 'keyUp' }), true)).toBe(false);
    expect(isFlyKey(press({ meta: true, isAutoRepeat: true }), true)).toBe(false);
  });
});
