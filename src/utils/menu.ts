/**
 * Pure menu navigation helpers so keyboard shortcut and selection logic can be
 * unit-tested without Phaser.
 */

/**
 * Wrap a menu selection index by `delta` across `count` items.
 */
export function wrapMenuIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return ((current + delta) % count + count) % count;
}

/**
 * Map keyboard `Digit1`–`Digit9` codes deterministically to sequential 0-based
 * level indices (`Digit1` -> 0, `Digit2` -> 1, ..., `Digit9` -> 8).
 * Returns `null` if `code` is not `Digit1`–`Digit9` or is out of bounds.
 */
export function digitShortcutToIndex(code: string, levelCount: number): number | null {
  const match = /^Digit([1-9])$/.exec(code);
  if (!match) return null;
  const index = Number(match[1]) - 1;
  return index >= 0 && index < levelCount ? index : null;
}
