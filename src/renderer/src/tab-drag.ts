/**
 * Reordering a row of tabs by dragging one (T2-21), as VS Code does: *Files*' open files and the shells' tabs. A
 * dragged tab carries only its own strip's type and key, never a path, so a terminal, a shell tab's file drop and
 * *Files*' tree all ignore it; and a tab moves only within its own strip. Dropped on a tab it goes beside it, on the
 * strip's blank part after the last tab.
 */

/** A strip whose tabs drag: each has its own drag type, so a tab dropped on another strip does nothing. */
export type TabStrip = 'file' | 'shell';

const DRAG_TYPES: Readonly<Record<TabStrip, string>> = {
  file: 'application/x-canopy-file-tab',
  shell: 'application/x-canopy-shell-tab',
};

/** The class a tab carries while a dragged tab would drop before or after it: one tab at a time. */
const BEFORE = 'tab-drop-before';
const AFTER = 'tab-drop-after';
/** The attribute that names a draggable tab's key, so its strip finds its last tab. */
const KEY_ATTRIBUTE = 'data-tab-key';

/**
 * The tab being dragged. A drag's data can't be read until the drop, so this says which tab it is while it moves;
 * the drag type still decides whether a strip takes it.
 */
let dragging: { readonly strip: TabStrip; readonly key: string } | undefined;

/**
 * `items` with the one keyed `from` moved beside the one keyed `to`: before it, or after it when `after`. The same
 * array when nothing moves (an unknown key, or a drop back on its own place).
 */
export function reordered<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  from: string,
  to: string,
  after: boolean,
): readonly T[] {
  const index = items.findIndex((item) => keyOf(item) === from);
  const target = items.findIndex((item) => keyOf(item) === to);
  if (index < 0 || target < 0) return items;
  const at = target + (after ? 1 : 0);
  // Before itself or right after itself: it stays.
  if (at === index || at === index + 1) return items;
  const moved = items[index] as T;
  const rest = items.filter((_, i) => i !== index);
  const place = at > index ? at - 1 : at;
  return [...rest.slice(0, place), moved, ...rest.slice(place)];
}

interface TabDragEvent {
  readonly dataTransfer: DataTransfer | null;
  readonly target: EventTarget | null;
  readonly currentTarget: EventTarget | null;
  readonly clientX: number;
  readonly relatedTarget?: EventTarget | null;
  preventDefault(): void;
  stopPropagation(): void;
}

/** Whether the pointer is over the right half of the tab: a drop there goes after it. */
function overRightHalf(event: TabDragEvent): boolean {
  if (!(event.currentTarget instanceof HTMLElement)) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX > box.left + box.width / 2;
}

function unmarkAll() {
  for (const tab of document.querySelectorAll(`.${BEFORE}, .${AFTER}`)) {
    tab.classList.remove(BEFORE, AFTER);
  }
}

/** Marks `tab` on `side`, and no other tab; or unmarks it. */
function mark(tab: EventTarget | null, side: 'before' | 'after' | undefined) {
  if (!(tab instanceof HTMLElement)) return;
  if (side !== undefined) unmarkAll();
  tab.classList.toggle(BEFORE, side === 'before');
  tab.classList.toggle(AFTER, side === 'after');
}

/** Whether this event's drag is one of `strip`'s tabs. */
function isStripDrag(event: TabDragEvent, strip: TabStrip): boolean {
  const types = event.dataTransfer?.types ?? [];
  return types.includes(DRAG_TYPES[strip]) && dragging?.strip === strip;
}

/** Whether this event's drag is a tab of `strip` other than `key` (a tab dropped on itself does nothing). */
function takes(event: TabDragEvent, strip: TabStrip, key: string): boolean {
  return isStripDrag(event, strip) && dragging?.key !== key;
}

/** Whether the drag left `event.currentTarget` itself, not just moved between its parts. */
function leftIt(event: TabDragEvent): boolean {
  const into = event.relatedTarget;
  return !(
    into instanceof Node &&
    event.currentTarget instanceof Node &&
    event.currentTarget.contains(into)
  );
}

/**
 * The props that make one tab draggable within its strip, and a place to drop the strip's other tabs: a line shows
 * on the side a drop would go, and `onMove` gets the dragged tab's key, this tab's, and whether it goes after it.
 */
export function tabDragHandlers(
  strip: TabStrip,
  key: string,
  onMove: (from: string, to: string, after: boolean) => void,
) {
  return {
    draggable: true,
    [KEY_ATTRIBUTE]: key,
    onDragStart: (event: TabDragEvent) => {
      if (event.dataTransfer === null) return;
      event.dataTransfer.setData(DRAG_TYPES[strip], key);
      event.dataTransfer.effectAllowed = 'move';
      dragging = { strip, key };
    },
    onDragOver: (event: TabDragEvent) => {
      if (!takes(event, strip, key)) return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move';
      mark(event.currentTarget, overRightHalf(event) ? 'after' : 'before');
    },
    onDragLeave: (event: TabDragEvent) => {
      // Moving between the tab's name and its ×, the drag leaves one of them, not the tab.
      if (leftIt(event)) mark(event.currentTarget, undefined);
    },
    onDrop: (event: TabDragEvent) => {
      mark(event.currentTarget, undefined);
      if (!takes(event, strip, key) || dragging === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      onMove(dragging.key, key, overRightHalf(event));
    },
    onDragEnd: () => {
      dragging = undefined;
      unmarkAll();
    },
  };
}

/**
 * The props for a strip's own element: a tab dropped on its blank part, past or beside its tabs, goes after the last
 * one, which shows the line. A drop on a tab is the tab's own (`tabDragHandlers`); a double-click is never a drop.
 */
export function stripDropHandlers(
  strip: TabStrip,
  onMove: (from: string, to: string, after: boolean) => void,
) {
  /** The strip's last draggable tab, when a drop on the blank part would move the dragged tab after it. */
  const lastTab = (event: TabDragEvent): HTMLElement | undefined => {
    if (!isStripDrag(event, strip) || !(event.currentTarget instanceof HTMLElement))
      return undefined;
    // Over a tab, the tab decides.
    if (event.target instanceof Element && event.target.closest(`[${KEY_ATTRIBUTE}]`) !== null) {
      return undefined;
    }
    const tabs = event.currentTarget.querySelectorAll<HTMLElement>(`[${KEY_ATTRIBUTE}]`);
    const last = tabs[tabs.length - 1];
    return last === undefined || last.getAttribute(KEY_ATTRIBUTE) === dragging?.key
      ? undefined
      : last;
  };
  return {
    onDragOver: (event: TabDragEvent) => {
      const last = lastTab(event);
      if (last === undefined) return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move';
      mark(last, 'after');
    },
    onDragLeave: (event: TabDragEvent) => {
      if (leftIt(event)) unmarkAll();
    },
    onDrop: (event: TabDragEvent) => {
      const last = lastTab(event);
      const to = last?.getAttribute(KEY_ATTRIBUTE);
      if (to === undefined || to === null || dragging === undefined) return;
      event.preventDefault();
      unmarkAll();
      onMove(dragging.key, to, true);
    },
  };
}
