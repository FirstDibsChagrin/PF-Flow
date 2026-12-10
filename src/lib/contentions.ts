// Contention markers and derived membership (pure; no Yjs, so it's unit-testable).
//
// ROWS. A sheet is a tree: top-level cells, each with responses (children) in the next column.
// The grid renders it so that every leaf (a cell with no visible children) ends one visual ROW;
// rows are numbered top to bottom in render order (depth-first, children in order). A cell spans
// from the row of its first leaf to the row of its last leaf; its START ROW is the row of its
// first leaf.
//
// MARKERS. A contention marker sits on a cell (`cont` = its name). It covers the marker cell's
// start row and every row below it on that tab, until the next marker's start row.
//
// MEMBERSHIP (never stored). A cell belongs to the group (contention or "Unsorted") that contains
// its start row. So:
//  - A marker on a top-level argument takes that whole argument and the arguments below it.
//  - A marker on a later response (say the 2nd answer to an argument, in column 2) starts the new
//    contention at that response's row: the response, its own responses, and the rows below join
//    the new contention, while the argument it answers (which starts on an earlier row) stays in
//    the contention above.
//  - A marker on a FIRST response shares its parent's start row (the UI only offers markers on
//    cells that start a row, but data from a partner or a template could have one): the
//    contention starts at that row, so the parent belongs to it too.
//  - Two markers on the same start row: the outermost (first in tree order) wins, the other is
//    ignored until it's on a row of its own.
//  - Rows above the first marker form the tab's "Unsorted" group (only if they hold any text).
//  - Unmarking a contention just removes its boundary: its rows fall into the group above.
//  - Cells past the last column (after a speaking-order switch) are ignored, as in the grid.
import type { Side, SheetKind, SpeechKey } from './model';

export interface CNode {
  id: string;
  text: string;
  empty?: boolean; // blank placeholder (a skipped column)
  ext?: boolean; // "extend" arrow cell
  cont?: string | null; // contention marker name ('' = unnamed); undefined/null = no marker
  mark?: string | null;
  call?: string | null;
  ask?: string | null;
  bold?: boolean;
  crossed?: boolean;
  children: CNode[];
}
export interface CColumn {
  key: SpeechKey;
  side: Side;
  short: string; // "AC", "NR", …
}
export interface CSheet {
  id: string;
  name: string;
  kind: SheetKind;
  unsortedName?: string;
  columns: CColumn[];
  roots: CNode[];
}

export interface Group {
  id: string; // 'c:<markerCellId>' or 'u:<sheetId>'
  kind: 'contention' | 'unsorted';
  sheetId: string;
  sheetName: string;
  sheetKind: SheetKind;
  number: number; // 1-based per tab for contentions; 0 for unsorted
  name: string;
  side: Side | null;
  markerId: string | null;
  firstRow: number;
  lastRow: number; // inclusive
  cellIds: string[]; // content cells (not placeholders), in grid order
}
export interface SheetAnalysis {
  sheet: CSheet;
  rowCount: number;
  groups: Group[];
  groupOf: Map<string, string>; // cell id -> group id
  startRow: Map<string, number>; // cell id -> start row
}

export const hasMarker = (n: CNode) => typeof n.cont === 'string';
const hasText = (n: CNode) => !n.empty && (n.ext || n.text.trim().length > 0);

export function analyzeSheet(sheet: CSheet): SheetAnalysis {
  const ncols = sheet.columns.length;
  const startRow = new Map<string, number>();
  const level = new Map<string, number>();
  const order: CNode[] = []; // tree (render) order
  let row = 0;
  const walk = (n: CNode, l: number) => {
    order.push(n);
    level.set(n.id, l);
    const kids = l + 1 < ncols ? n.children : [];
    if (kids.length === 0) {
      startRow.set(n.id, row);
      row++;
      return;
    }
    const before = row;
    for (const c of kids) walk(c, l + 1);
    startRow.set(n.id, before);
  };
  for (const r of sheet.roots) walk(r, 0);
  const rowCount = row;

  // markers: by start row, outermost first; one per row
  const markers: CNode[] = [];
  const usedRows = new Set<number>();
  for (const n of order) {
    if (!hasMarker(n)) continue;
    const r = startRow.get(n.id)!;
    if (usedRows.has(r)) continue;
    usedRows.add(r);
    markers.push(n);
  }
  markers.sort((a, b) => startRow.get(a.id)! - startRow.get(b.id)!);

  const groups: Group[] = [];
  const firstMarkerRow = markers.length ? startRow.get(markers[0].id)! : rowCount;
  const unsortedHasText = order.some((n) => startRow.get(n.id)! < firstMarkerRow && hasText(n));
  if (unsortedHasText) {
    groups.push({
      id: `u:${sheet.id}`,
      kind: 'unsorted',
      sheetId: sheet.id,
      sheetName: sheet.name,
      sheetKind: sheet.kind,
      number: 0,
      name: sheet.unsortedName?.trim() || 'Unsorted',
      side: sheet.kind === 'extra' ? null : sheet.kind,
      markerId: null,
      firstRow: 0,
      lastRow: firstMarkerRow - 1,
      cellIds: [],
    });
  }
  markers.forEach((m, i) => {
    const first = startRow.get(m.id)!;
    const last = i + 1 < markers.length ? startRow.get(markers[i + 1].id)! - 1 : rowCount - 1;
    const col = sheet.columns[level.get(m.id)!];
    groups.push({
      id: `c:${m.id}`,
      kind: 'contention',
      sheetId: sheet.id,
      sheetName: sheet.name,
      sheetKind: sheet.kind,
      number: i + 1,
      name: (m.cont ?? '').trim(),
      // on the Aff / Con tabs a contention is that team's; on extra tabs, the marked column's side
      side: sheet.kind === 'extra' ? (col?.side ?? null) : sheet.kind,
      markerId: m.id,
      firstRow: first,
      lastRow: last,
      cellIds: [],
    });
  });

  const groupOf = new Map<string, string>();
  for (const n of order) {
    if (n.empty) continue;
    const r = startRow.get(n.id)!;
    const g = groups.find((g) => r >= g.firstRow && r <= g.lastRow);
    if (!g) continue;
    groupOf.set(n.id, g.id);
    g.cellIds.push(n.id);
  }
  return { sheet, rowCount, groups, groupOf, startRow };
}

/** "C2: Climate" (or "C2" when unnamed); unsorted groups use their name. */
export function groupTitle(g: Group): string {
  if (g.kind === 'unsorted') return g.name;
  return g.name ? `C${g.number}: ${g.name}` : `C${g.number}`;
}

/** A sensible default marker name from the cell's text. */
export function defaultContentionName(text: string, max = 40): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).trim() + '…';
}

// ---------- condensed thread ----------
export interface ThreadNode {
  id: string;
  text: string;
  col: string; // speech short label, e.g. "AC"
  side: Side;
  ext: boolean;
  mark: string | null;
  call: string | null;
  ask: string | null;
  children: ThreadNode[];
}

/**
 * A group's cells as an indented thread: each cell with its responses beneath it, placeholders
 * skipped (their children move up). Cells whose parent is in another group start their own branch.
 * `onlyGroup` null = the whole tab (used for the weighing tab).
 */
export function buildThread(a: SheetAnalysis, onlyGroup: string | null): ThreadNode[] {
  const { sheet } = a;
  const ncols = sheet.columns.length;
  const roots: ThreadNode[] = [];
  const walk = (n: CNode, l: number, parent: ThreadNode | null) => {
    if (l >= ncols) return;
    const inGroup = onlyGroup === null ? !n.empty : a.groupOf.get(n.id) === onlyGroup;
    let next = parent;
    if (!n.empty) {
      if (inGroup && hasText(n)) {
        const col = sheet.columns[l];
        const t: ThreadNode = {
          id: n.id,
          text: n.ext ? '→ extended' : n.text.trim(),
          col: col.short,
          side: col.side,
          ext: !!n.ext,
          mark: n.mark ?? null,
          call: n.call ?? null,
          ask: n.ask ?? null,
          children: [],
        };
        (parent ? parent.children : roots).push(t);
        next = t;
      } else if (!inGroup) next = null; // a cell from another group: its in-group responses start fresh
    }
    for (const c of n.children) walk(c, l + 1, next);
  };
  for (const r of sheet.roots) walk(r, 0, null);
  return roots;
}

// ---------- speech organizer ----------
export const WEIGHING_ITEM = 'w';
export interface OrgItem {
  id: string;
  kind: 'contention' | 'unsorted' | 'weighing';
  group: Group | null;
  side: Side | null;
  ours: boolean | null; // null when My side is unset or the item has no side
  label: string; // "Our C1", "Their C2", "Weighing C1", "Unsorted (Aff tab)", "Weighing"
}

export function itemLabel(g: Group, mySide: Side | null): string {
  if (g.kind === 'unsorted') return `${g.name} (${g.sheetName} tab)`;
  if (g.sheetKind === 'extra') return `${g.sheetName} C${g.number}`;
  if (!mySide || !g.side) return `${g.side === 'aff' ? 'Aff' : 'Con'} C${g.number}`;
  return `${g.side === mySide ? 'Our' : 'Their'} C${g.number}`;
}

/**
 * The speech order. Default (nothing stored yet): our groups in grid order, then theirs, then
 * groups with no side, then the weighing item. A stored order wins; items it doesn't mention
 * (new contentions) are appended in default order; stored ids that no longer exist are dropped.
 */
export function organize(
  analyses: SheetAnalysis[],
  mySide: Side | null,
  storedOrder: string[],
  out: Set<string>,
): { order: OrgItem[]; notGoing: OrgItem[] } {
  const all: OrgItem[] = [];
  for (const a of analyses)
    for (const g of a.groups)
      all.push({ id: g.id, kind: g.kind, group: g, side: g.side, ours: mySide && g.side ? g.side === mySide : null, label: itemLabel(g, mySide) });
  const rank = (i: OrgItem) => (i.ours === true ? 0 : i.ours === false ? 1 : i.side ? (i.side === 'aff' ? 0 : 1) : 2);
  const defaults = [...all.map((x, i) => ({ x, i }))].sort((p, q) => rank(p.x) - rank(q.x) || p.i - q.i).map((p) => p.x);
  defaults.push({ id: WEIGHING_ITEM, kind: 'weighing', group: null, side: null, ours: null, label: 'Weighing' });
  const byId = new Map(defaults.map((x) => [x.id, x]));
  const seen = new Set<string>();
  const ordered: OrgItem[] = [];
  for (const id of storedOrder) {
    const it = byId.get(id);
    if (it && !seen.has(id)) {
      seen.add(id);
      ordered.push(it);
    }
  }
  for (const it of defaults) if (!seen.has(it.id)) ordered.push(it);
  return { order: ordered.filter((i) => !out.has(i.id)), notGoing: ordered.filter((i) => out.has(i.id)) };
}

/** Move `id` to sit before `beforeId` (null = end) in the full order (active + not-going). */
export function moveInOrder(full: string[], id: string, beforeId: string | null): string[] {
  const rest = full.filter((x) => x !== id);
  const at = beforeId === null ? rest.length : rest.indexOf(beforeId);
  rest.splice(at < 0 ? rest.length : at, 0, id);
  return rest;
}
