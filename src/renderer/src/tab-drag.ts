/**
 * Reordering a row of tabs by dragging one (T2-21), as VS Code does: *Files*' open files and the shells' tabs. A
 * dragged tab carries only its own strip's type and key, never a path, so a terminal, a shell tab's file drop and
 * *Files*' tree all ignore it; and a tab moves only within its own strip.
 */

/** A strip whose tabs drag: each has its own drag type, so a tab dropped on another strip does nothing. */
export type TabStrip = 'file' | 'shell';

const DRAG_TYPES: Readonly<Record<TabStrip, string>> = {
  file: 'application/x-canopy-file-tab',
  shell: 'application/x-canopy-shell-tab',
};

/** The class a tab carries while a dragged tab would drop before or after it. */
const BEFORE = 'tab-drop-before';
const AFTER = 'tab-drop-after';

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

function mark(event: TabDragEvent, side: 'before' | 'after' | undefined) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  event.currentTarget.classList.toggle(BEFORE, side === 'before');
  event.currentTarget.classList.toggle(AFTER, side === 'after');
}

/** Whether this event's drag is a tab of `strip` other than `key` (a tab dropped on itself does nothing). */
function takes(event: TabDragEvent, strip: TabStrip, key: string): boolean {
  const types = event.dataTransfer?.types ?? [];
  return (
    types.includes(DRAG_TYPES[strip]) &&
    dragging !== undefined &&
    dragging.strip === strip &&
    dragging.key !== key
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
      mark(event, overRightHalf(event) ? 'after' : 'before');
    },
    onDragLeave: (event: TabDragEvent) => {
      // Moving between the tab's name and its ×, the drag leaves one of them, not the tab.
      const into = event.relatedTarget;
      if (
        into instanceof Node &&
        event.currentTarget instanceof Node &&
        event.currentTarget.contains(into)
      ) {
        return;
      }
      mark(event, undefined);
    },
    onDrop: (event: TabDragEvent) => {
      mark(event, undefined);
      if (!takes(event, strip, key) || dragging === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      onMove(dragging.key, key, overRightHalf(event));
    },
    onDragEnd: () => {
      dragging = undefined;
      for (const tab of document.querySelectorAll(`.${BEFORE}, .${AFTER}`)) {
        tab.classList.remove(BEFORE, AFTER);
      }
    },
  };
}
