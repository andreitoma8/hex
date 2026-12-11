/**
 * Hiding a diagram's risk notes without losing them. The canvas shows a filtered copy;
 * saves and exports merge the visible elements back into the full scene by id, so the
 * hidden notes (and bindings to them) always survive an edit. Pure.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type El = Record<string, any>;

/**
 * Element ids that make up the given nodes: annotation nodes (`note-<i>` from the spec)
 * with their two numbered callouts, the scene's header text (`takeaway`), their labels,
 * and any arrow bound to them (leader lines in scenes built before notes moved to the
 * side column).
 */
export function hiddenIds(elements: readonly El[], nodes: readonly string[]): Set<string> {
  const want = new Set(nodes.flatMap((n) => [n, `${n}-num`, `${n}-at`]));
  const out = new Set<string>();
  for (const e of elements)
    if (want.has(e.customData?.hexNode) || want.has(e.customData?.hexHeader)) out.add(e.id);
  for (const e of elements)
    if (
      e.type === 'arrow' &&
      (out.has(e.startBinding?.elementId) || out.has(e.endBinding?.elementId))
    )
      out.add(e.id);
  for (const e of elements) if (e.containerId && out.has(e.containerId)) out.add(e.id);
  return out;
}

/**
 * The full scene after editing its visible part: original order kept, hidden elements
 * untouched, deleted ones dropped, new ones appended, and bindings to hidden elements
 * restored on elements the canvas may have repaired them off.
 */
export function mergeHidden(
  full: readonly El[],
  visible: readonly El[],
  hidden: Set<string>,
): El[] {
  const now = new Map(visible.map((e) => [e.id as string, e]));
  const out: El[] = [];
  for (const orig of full) {
    if (hidden.has(orig.id)) {
      out.push(orig);
      continue;
    }
    const cur = now.get(orig.id);
    if (!cur) continue;
    now.delete(orig.id);
    const had = (cur.boundElements ?? []) as El[];
    const lost = ((orig.boundElements ?? []) as El[]).filter(
      (b) => hidden.has(b.id) && !had.some((x) => x.id === b.id),
    );
    out.push(lost.length ? { ...cur, boundElements: [...had, ...lost] } : cur);
  }
  for (const e of now.values()) out.push(e);
  return out.filter((e) => !e.isDeleted);
}
