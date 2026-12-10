// "Ask" marker: something to ask in crossfire. An independent flag on a cell (coexists with
// every other mark), stored on the node so it syncs, merges offline, is versioned and undoable.
//   ask:       'toask' | 'asked' | 'answered'   (absent = not marked)
//   askCx:     'cx1' | 'cx2' | 'gcx'            (optional crossfire tag)
//   askNote:   Y.Text                           (the exact question)
//   askAnswer: Y.Text                           (their answer; doubles as a concessions record)
import * as Y from 'yjs';
import { getNode } from './model';
import { LOCAL } from './sync';

export type AskStatus = 'toask' | 'asked' | 'answered';
export type AskCx = 'cx1' | 'cx2' | 'gcx';
export const ASK_STATUSES: AskStatus[] = ['toask', 'asked', 'answered'];
export const ASK_LABEL: Record<AskStatus, string> = { toask: 'To ask', asked: 'Asked', answered: 'Answered' };
export const CX_TAGS: AskCx[] = ['cx1', 'cx2', 'gcx'];
export const CX_LABEL: Record<AskCx, string> = { cx1: 'First Crossfire', cx2: 'Second Crossfire', gcx: 'Grand Crossfire' };
export const CX_SHORT: Record<AskCx, string> = { cx1: 'CX1', cx2: 'CX2', gcx: 'GCX' };

export const askOf = (d: Y.Doc, id: string): AskStatus | null => (getNode(d, id)?.get('ask') as AskStatus) ?? null;
export const askText = (d: Y.Doc, id: string, f: 'askNote' | 'askAnswer'): Y.Text | undefined => {
  const t = getNode(d, id)?.get(f);
  return t instanceof Y.Text ? t : undefined;
};

/** Mark (status) or clear (null). Marking creates the note/answer fields in the same edit. */
export function setAsk(d: Y.Doc, id: string, status: AskStatus | null) {
  const n = getNode(d, id);
  if (!n) return;
  d.transact(() => {
    if (!status) {
      for (const k of ['ask', 'askCx', 'askNote', 'askAnswer']) n.delete(k);
      return;
    }
    n.set('ask', status);
    if (!(n.get('askNote') instanceof Y.Text)) n.set('askNote', new Y.Text());
    if (!(n.get('askAnswer') instanceof Y.Text)) n.set('askAnswer', new Y.Text());
  }, LOCAL);
}
export function setAskCx(d: Y.Doc, id: string, cx: AskCx | null) {
  const n = getNode(d, id);
  if (!n) return;
  d.transact(() => (cx ? n.set('askCx', cx) : n.delete('askCx')), LOCAL);
}
export const toggleAsk = (d: Y.Doc, id: string) => setAsk(d, id, askOf(d, id) ? null : 'toask');
export function cycleAsk(d: Y.Doc, id: string) {
  const cur = askOf(d, id);
  setAsk(d, id, cur ? ASK_STATUSES[(ASK_STATUSES.indexOf(cur) + 1) % ASK_STATUSES.length] : 'toask');
}
