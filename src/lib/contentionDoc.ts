// Flow-document side of contention markers (synced, offline-safe, undoable).
//
// On cells (node maps):  cont: string   contention marker (its name; '' = unnamed)
import * as Y from 'yjs';
import type { FlowEditor } from './editor';
import { analyzeSheet, type CNode, type CSheet, type SheetAnalysis } from './contentions';
import { getNode, liveChildren, nodesMap, rootOf, sheetsMap, type Mark } from './model';
import { LOCAL } from './sync';

// ---------- markers ----------
export const contentionOf = (d: Y.Doc, id: string): string | null => {
  const v = getNode(d, id)?.get('cont');
  return typeof v === 'string' ? v : null;
};
export function setContention(d: Y.Doc, id: string, name: string | null) {
  const n = getNode(d, id);
  if (!n) return;
  d.transact(() => {
    if (name === null) n.delete('cont');
    else n.set('cont', name.trim().slice(0, 80));
  }, LOCAL);
}
// ---------- live doc -> analyzer input ----------
function toNode(d: Y.Doc, id: string): CNode | null {
  const n = nodesMap(d).get(id);
  if (!n) return null;
  const cont = n.get('cont');
  return {
    id,
    text: String(n.get('text') ?? ''),
    empty: !!n.get('empty'),
    ext: !!n.get('ext'),
    cont: typeof cont === 'string' ? cont : null,
    mark: (n.get('mark') as Mark) ?? null,
    call: n.get('call') ?? null,
    ask: n.get('ask') ?? null,
    children: liveChildren(d, id)
      .map((c) => toNode(d, c))
      .filter(Boolean) as CNode[],
  };
}
export function sheetForAnalysis(editor: FlowEditor, sheetId: string): CSheet {
  const d = editor.doc;
  const s = sheetsMap(d).get(sheetId);
  return {
    id: sheetId,
    name: s?.get('name') ?? 'Tab',
    kind: s?.get('kind') ?? 'extra',
    unsortedName: s?.get('unsortedName'),
    columns: editor.columns(sheetId).map((c) => ({ key: c.key, side: c.side, short: c.short })),
    roots: liveChildren(d, rootOf(sheetId))
      .map((r) => toNode(d, r))
      .filter(Boolean) as CNode[],
  };
}
export function analyzeFlow(editor: FlowEditor): SheetAnalysis[] {
  return editor.sheets().map((s) => analyzeSheet(sheetForAnalysis(editor, s)));
}

/** Colors for contention labels, by number (cycles). */
export const CONT_COLORS = ['#6366f1', '#0d9488', '#d97706', '#db2777', '#2563eb', '#7c3aed', '#16a34a', '#dc2626'];
export const contColor = (n: number) => CONT_COLORS[(Math.max(1, n) - 1) % CONT_COLORS.length];

/** Per-cell info the grid needs to draw contention labels/dividers. */
export interface ContCellInfo {
  number: number;
  name: string;
  firstRow: boolean; // the marker is on the tab's first row (no divider needed)
}
export function contentionCells(analyses: SheetAnalysis[]): Record<string, ContCellInfo> {
  const out: Record<string, ContCellInfo> = {};
  for (const a of analyses)
    for (const g of a.groups)
      if (g.kind === 'contention' && g.markerId) out[g.markerId] = { number: g.number, name: g.name, firstRow: g.firstRow === 0 };
  return out;
}
