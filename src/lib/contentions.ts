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
