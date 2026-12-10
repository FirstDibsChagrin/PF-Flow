import { useState } from 'react';
import type { FlowEditor } from '../lib/editor';
import { ASK_LABEL, ASK_STATUSES, CX_SHORT, CX_TAGS, type AskCx, type AskStatus } from '../lib/ask';
import { getNode, liveChildren, meta, nodesMap, rootOf, sheetsMap } from '../lib/model';
import { useY, useYThrottled } from '../lib/yhooks';
import { cls } from '../lib/util';
import { DockFrame } from './Dock';
import { AskEditor } from './Sheet';

const PREF = 'pf.cx.filters';
type CxFilter = AskCx | 'none' | null;
function loadPrefs(): { status: AskStatus | null; cx: CxFilter } {
  try {
    return { status: null, cx: null, ...JSON.parse(sessionStorage.getItem(PREF) || '{}') };
  } catch {
    return { status: null, cx: null };
  }
}

/** Asked cells of a tab, in grid order (top to bottom, left to right within a row). */
function asksInSheet(editor: FlowEditor, sheet: string): string[] {
  const d = editor.doc;
  const out: string[] = [];
  const walk = (id: string) => {
    if (getNode(d, id)?.get('ask')) out.push(id);
    for (const c of liveChildren(d, id)) walk(c);
  };
  for (const r of liveChildren(d, rootOf(sheet))) walk(r);
  return out;
}

/** Every Ask on the flow, grouped by tab. */
export function CrossfirePanel({ editor, onClose }: { editor: FlowEditor; onClose: () => void }) {
  const doc = editor.doc;
  useYThrottled(nodesMap(doc), 150);
  useY(sheetsMap(doc), true);
  useY(meta(doc));
  const [prefs, setPrefsState] = useState(loadPrefs);
  const setPrefs = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p };
    setPrefsState(next);
    try {
      sessionStorage.setItem(PREF, JSON.stringify(next));
    } catch {}
  };
  const [open, setOpen] = useState<string | null>(null);

  const groups: { sheet: string; name: string; kind: string; ids: string[] }[] = [];
  let anyAsk = false;
  for (const sheet of editor.sheets()) {
    const all = asksInSheet(editor, sheet);
    if (all.length) anyAsk = true;
    const ids = all.filter((id) => {
      const n = getNode(doc, id)!;
      const st = n.get('ask') as AskStatus;
      const cx = (n.get('askCx') as AskCx | undefined) ?? null;
      if (prefs.status && st !== prefs.status) return false;
      if (prefs.cx === 'none' ? cx !== null : prefs.cx && cx !== prefs.cx) return false;
      return true;
    });
    const s = sheetsMap(doc).get(sheet);
    if (ids.length) groups.push({ sheet, name: s?.get('name') ?? 'Tab', kind: s?.get('kind') ?? 'extra', ids });
  }

  const pill = (active: boolean, extra?: string) => cls('rounded-full border px-2.5 py-0.5 text-[12px]', active ? 'font-semibold' : 't2 bd hover:bg-[var(--hover-bg)]', active && extra);
  return (
    <DockFrame title="Crossfire asks" onClose={onClose} testid="crossfire" width={440}>
      <div className="space-y-1.5 border-b bd px-3 py-2">
        <div className="flex flex-wrap gap-1" data-testid="ask-filter">
          {([null, ...ASK_STATUSES] as (AskStatus | null)[]).map((s) => (
            <button
              key={s ?? 'all'}
              className={pill(prefs.status === s, s ? `ask-pill ask-${s} border-transparent` : '')}
              style={prefs.status === s && !s ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
              onClick={() => setPrefs({ status: s })}
              data-testid={`askf-${s ?? 'all'}`}
            >
              {s ? ASK_LABEL[s] : 'Any status'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1" data-testid="cx-filter">
          {([null, ...CX_TAGS, 'none'] as CxFilter[]).map((c) => (
            <button
              key={c ?? 'all'}
              className={pill(prefs.cx === c)}
              style={prefs.cx === c ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
              onClick={() => setPrefs({ cx: c })}
              data-testid={`cxf-${c ?? 'all'}`}
            >
              {c === null ? 'Any crossfire' : c === 'none' ? 'Untagged' : CX_SHORT[c]}
            </button>
          ))}
        </div>
      </div>
      <div className="px-2 py-2">
        {!groups.length && (
          <div className="t3 px-3 py-10 text-center text-[12.5px] leading-relaxed">
            {anyAsk ? (
              'Nothing matches these filters.'
            ) : (
              <>
                No asks yet.
                <br />
                Select a cell and press Alt+6 (or right-click → Ask in crossfire) to save a question for crossfire.
              </>
            )}
          </div>
        )}
        {groups.map(({ sheet, name, kind, ids }) => (
          <section key={sheet} className="mb-2" data-testid="cx-group">
            <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: kind === 'aff' ? 'var(--aff)' : kind === 'con' ? 'var(--con)' : 'var(--text-3)' }}>
              {name}
            </div>
            {ids.map((id) => (
              <AskRow key={id} editor={editor} id={id} open={open === id} onToggle={() => setOpen(open === id ? null : id)} />
            ))}
          </section>
        ))}
      </div>
    </DockFrame>
  );
}

function AskRow({ editor, id, open, onToggle }: { editor: FlowEditor; id: string; open: boolean; onToggle: () => void }) {
  const n = getNode(editor.doc, id);
  useY(n);
  if (!n) return null;
  const st = n.get('ask') as AskStatus;
  const cx = n.get('askCx') as AskCx | undefined;
  const note = String(n.get('askNote') ?? '').trim();
  const answer = String(n.get('askAnswer') ?? '').trim();
  const text = String(n.get('text') ?? '').trim();
  return (
    <div className={cls('rounded-lg', open && 'border bd')} data-testid="cx-item">
      <div className="group flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--hover-bg)]" onClick={() => editor.reveal(id)} title="Jump to the cell">
        <span className={cls('ask-pill mt-0.5 shrink-0 rounded px-1.5 text-[10.5px] font-bold', `ask-${st}`)}>{ASK_LABEL[st]}</span>
        <div className="min-w-0 flex-1">
          <div className={cls('text-[13px] leading-snug', !note && 't2')}>{note || text || <i className="t3">Empty cell</i>}</div>
          {note && text && <div className="t3 truncate text-[11.5px]">on “{text}”</div>}
          {answer && (
            <div className="t2 mt-0.5 text-[12px]">
              <b>Answer:</b> {answer}
            </div>
          )}
        </div>
        {cx && <span className="t3 shrink-0 font-mono text-[10.5px] font-bold">{CX_SHORT[cx]}</span>}
        <button
          className="btn shrink-0 !px-1.5 !py-0.5 text-[11px]"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          data-testid="cx-edit"
        >
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && (
        <div className="border-t bd px-2 py-2">
          <AskEditor editor={editor} id={id} compact />
        </div>
      )}
    </div>
  );
}
