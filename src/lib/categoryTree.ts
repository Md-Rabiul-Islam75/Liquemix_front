import type { Category, EntityId } from "@/types/Catalog";

/** The only fields the tree helpers need, so trimmed category objects
 *  (e.g. the ones handed to client components) work as well as full ones. */
type TreeNode = Pick<Category, "id" | "parentId">;

const ROOT = "__root__";

/**
 * Build the set of "allowed" category ids for a filter click: the
 * clicked category itself plus every descendant. Standard B2B catalog
 * UX — clicking a parent surfaces products attached to any sub or
 * tertiary category beneath it, so editors don't have to double-tag
 * every product. Leaf clicks naturally collapse to a one-element set
 * (just the leaf), preserving strict filtering for explicit picks.
 */
export function descendantIdSet(
  allCats: readonly TreeNode[],
  rootId: EntityId
): Set<string> {
  const childrenOf = new Map<string, TreeNode[]>();
  for (const c of allCats) {
    const key = c.parentId != null ? String(c.parentId) : ROOT;
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key)!.push(c);
  }
  const out = new Set<string>([String(rootId)]);
  const stack: string[] = [String(rootId)];
  while (stack.length) {
    const id = stack.pop()!;
    for (const kid of childrenOf.get(id) ?? []) {
      const sid = String(kid.id);
      if (!out.has(sid)) {
        out.add(sid);
        stack.push(sid);
      }
    }
  }
  return out;
}

/**
 * Walk a flat category list into display order (parents before their
 * children, siblings by menuOrder) and tag each row with its depth so a
 * sidebar can indent it. Nothing is dropped: a category whose parent is
 * missing from the list (e.g. an inactive parent) is promoted to a root.
 */
export function flattenWithDepth<T extends TreeNode & { menuOrder: number }>(
  flat: readonly T[]
): (T & { depth: number })[] {
  const ids = new Set(flat.map((c) => String(c.id)));
  const byParent = new Map<string, T[]>();
  for (const c of flat) {
    const parent = c.parentId != null ? String(c.parentId) : null;
    const key = parent && ids.has(parent) ? parent : ROOT;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(c);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0));
  }

  const out: (T & { depth: number })[] = [];
  const seen = new Set<string>();
  const walk = (key: string, depth: number) => {
    for (const c of byParent.get(key) ?? []) {
      const id = String(c.id);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ ...c, depth });
      walk(id, depth + 1);
    }
  };
  walk(ROOT, 0);
  // Defensive: rows caught in a parent cycle are never reached from the
  // root — surface them at the top level rather than hiding them.
  for (const c of flat) {
    const id = String(c.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ ...c, depth: 0 });
    walk(id, 1);
  }
  return out;
}
