import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FlowEditor } from '../lib/editor';
import { buildThread, groupTitle, moveInOrder, organize, WEIGHING_ITEM, type OrgItem, type SheetAnalysis, type ThreadNode } from '../lib/contentions';
import { analyzeFlow, contColor, ensureOrg, orgOrder, orgOut, orgRoot, renameUnsorted, setOrder, setOut, setWeighTab, weighNote } from '../lib/organizer';
import { meta, nodesMap, sheetsMap, type Side } from '../lib/model';
import { roundMap, setRoundValue } from '../lib/round';
import { patchSettings, useSettings } from '../lib/settings';
import { LOCAL } from '../lib/sync';
import { useY, useYThrottled } from '../lib/yhooks';
import { cls } from '../lib/util';
import { DockFrame } from './Dock';
import { YTextInput } from './RoundInfo';
import { renameContention } from './Sheet';
import { Icon, promptDialog } from './ui';

const MARK_CHIP: Record<string, [string, string]> = {
  dropped: ['Dropped', 'var(--drop)'],
  extended: ['Extended', 'var(--ext)'],
  turned: ['Turned', 'var(--turn)'],
};

/** Everything the panel shows, derived from the flow (and recomputed as it changes). */
function useOrganizer(editor: FlowEditor) {
  const doc = editor.doc;
  useYThrottled(nodesMap(doc), 150);
  useY(sheetsMap(doc), true);
  useY(meta(doc));
  useY(orgRoot(doc), true);
  useY(roundMap(doc));
  const analyses = analyzeFlow(editor);
  const mySide = (roundMap(doc).get('side') as Side) || null;
  const stored = orgOrder(doc)?.toArray() ?? [];
  const out = new Set([...(orgOut(doc)?.keys() ?? [])]);
  // The weighing tab is shown through the Weighing item, so its unsorted rows are not an item of
  // their own (a contention marked on that tab still is).
  const wTab = weighingTab(analyses, orgRoot(doc).get('weighTab'));
  const listed = analyses.map((a) => (a === wTab ? { ...a, groups: a.groups.filter((g) => g.kind === 'contention') } : a));
  const { order, notGoing } = organize(listed, mySide, stored, out);
  return { analyses, mySide, order, notGoing };
}

/** The tab the Weighing item shows: the one picked, else the extra tab named "Weighing", else the only extra tab. */
function weighingTab(analyses: SheetAnalysis[], stored: string | undefined) {
  const extras = analyses.filter((a) => a.sheet.kind === 'extra');
  return extras.find((a) => a.sheet.id === stored) ?? extras.find((a) => a.sheet.name.trim().toLowerCase() === 'weighing') ?? (extras.length === 1 ? extras[0] : undefined);
}

export function OrganizerPanel({ editor, onClose }: { editor: FlowEditor; onClose: () => void }) {
  const doc = editor.doc;
  useEffect(() => ensureOrg(doc), [doc]);
  const { analyses, mySide, order, notGoing } = useOrganizer(editor);
  const fontSize = useSettings((s) => s.orgFontSize);
  const hideDropped = useSettings((s) => s.orgHideDropped);
  const [open, setOpen] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [showOut, setShowOut] = useState(true);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null); // item id, '__end' or '__out'
  const listRef = useRef<HTMLDivElement>(null);
  const fullIds = [...order, ...notGoing].map((i) => i.id);
  const target = editor.orgTarget;

  // opened from a grid label: expand and scroll to that contention
  useLayoutEffect(() => {
    const t = target.get();
    if (!t) return;
    setOpen(t);
    setSel(t);
    target.set(null);
    setTimeout(() => listRef.current?.querySelector(`[data-item="${t}"]`)?.scrollIntoView({ block: 'start' }), 30);
  });

  const st = useRef({ order, notGoing, sel, open });
  st.current = { order, notGoing, sel, open };

  // reorder helpers (each is one undo step for whoever does it)
  const step = (f: () => void) => {
    editor.undo.stopCapturing();
    doc.transact(f, LOCAL);
    editor.undo.stopCapturing();
  };
  const moveBy = (id: string, dir: -1 | 1) => {
    const { order, notGoing } = st.current; // latest, also when called from the key handler
    const ids = order.map((i) => i.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    step(() => setOrder(doc, [...ids, ...notGoing.map((x) => x.id)]));
  };
  const dropBefore = (id: string, beforeId: string | null) =>
    step(() => {
      setOrder(doc, moveInOrder(fullIds, id, beforeId));
      setOut(doc, id, false);
    });
  const goOut = (id: string, isOut: boolean) => step(() => setOut(doc, id, isOut));

  // panel keyboard: ↑/↓ select, Shift+↑/↓ move, Enter open, N not going for
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (document.querySelector('.fixed.inset-0.z-50')) return;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.closest('[data-cell]') || e.altKey || e.metaKey || e.ctrlKey) return;
      const s = st.current;
      const all = [...s.order, ...s.notGoing];
      const i = s.sel ? all.findIndex((x) => x.id === s.sel) : -1;
      const pick = (j: number) => {
        const it = all[Math.max(0, Math.min(all.length - 1, j))];
        if (!it) return;
        setSel(it.id);
        listRef.current?.querySelector(`[data-item="${it.id}"]`)?.scrollIntoView({ block: 'nearest' });
      };
      let handled = true;
      if (e.key === 'ArrowDown' && e.shiftKey && s.sel) moveBy(s.sel, 1);
      else if (e.key === 'ArrowUp' && e.shiftKey && s.sel) moveBy(s.sel, -1);
      else if (e.key === 'ArrowDown' || e.key === 'j') pick(i + 1);
      else if (e.key === 'ArrowUp' || e.key === 'k') pick(i - 1);
      else if ((e.key === 'Enter' || e.key === ' ') && s.sel) setOpen(s.open === s.sel ? null : s.sel);
      else if (e.key === 'n' && s.sel) goOut(s.sel, !s.notGoing.some((x) => x.id === s.sel));
      else if (e.key === 'Escape' && s.open) setOpen(null);
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);

  const row = (it: OrgItem, idx: number | null, isOut: boolean) => (
    <ItemRow
      key={it.id}
      it={it}
      idx={idx}
      isOut={isOut}
      editor={editor}
      analyses={analyses}
      selected={sel === it.id}
      expanded={open === it.id}
      dragOver={over === it.id}
      fontSize={fontSize}
      hideDropped={hideDropped}
      onToggle={() => {
        setSel(it.id);
        setOpen(open === it.id ? null : it.id);
      }}
      onUp={() => moveBy(it.id, -1)}
      onDown={() => moveBy(it.id, 1)}
      canUp={!isOut && idx !== null && idx > 0}
      canDown={!isOut && idx !== null && idx < order.length - 1}
      onOut={() => goOut(it.id, !isOut)}
      onDragStart={() => setDrag(it.id)}
      onDragEnd={() => (setDrag(null), setOver(null))}
      onDragOver={(e) => {
        if (!drag || drag === it.id) return;
        e.preventDefault();
        setOver(it.id);
      }}
      onDrop={() => {
        if (drag && drag !== it.id) {
          // dropping onto a "not going for" item moves it there; onto an active item, before it
          if (isOut) goOut(drag, true);
          else dropBefore(drag, it.id);
        }
        setDrag(null);
        setOver(null);
      }}
    />
  );

  const judging = meta(doc).get('purpose') === 'judge';
  return (
    <DockFrame
      title="Speech organizer"
      onClose={onClose}
      width={open ? 520 : 420}
      testid="organizer"
      actions={
        <div className="flex items-center gap-2">
          <label className="t2 flex cursor-pointer items-center gap-1 whitespace-nowrap text-[11.5px]" title="Hide dropped cells in the condensed view">
            <input type="checkbox" className="accent-[var(--accent)]" checked={hideDropped} onChange={(e) => patchSettings({ orgHideDropped: e.target.checked })} data-testid="hide-dropped" />
            Hide dropped
          </label>
          <div className="flex items-center gap-0.5" title="Text size of the condensed view (this device)">
            <button className="btn !px-1.5 !py-0.5 text-[12px]" onClick={() => patchSettings({ orgFontSize: Math.max(13, fontSize - 1) })} data-testid="org-smaller">
              A−
            </button>
            <span className="t3 w-5 text-center text-[11px]">{fontSize}</span>
            <button className="btn !px-1.5 !py-0.5 text-[14px]" onClick={() => patchSettings({ orgFontSize: Math.min(28, fontSize + 1) })} data-testid="org-bigger">
              A+
            </button>
          </div>
        </div>
      }
      footer={<div className="t3 px-4 py-2 text-[11px]">Drag to reorder · ↑/↓ select · Shift+↑/↓ move · Enter open · N not going for</div>}
    >
      <div ref={listRef} className="px-2 py-2" data-testid="org-list">
        {!mySide && !judging && (
          <div className="mx-1 mb-2 flex items-center gap-2 rounded-lg border bd px-3 py-2 text-[12.5px]" data-testid="org-set-side">
            <span className="t2 flex-1">Set My side so contentions read “Our” and “Their”:</span>
            {(['aff', 'con'] as Side[]).map((s) => (
              <button key={s} className="btn btn-outline !px-2 !py-0.5" onClick={() => setRoundValue(doc, 'side', s)}>
                {s === 'aff' ? 'Aff' : 'Con'}
              </button>
            ))}
          </div>
        )}
        {order.length === 1 && notGoing.length === 0 && (
          <div className="t3 mx-1 mb-2 rounded-lg border border-dashed bd px-3 py-3 text-[12.5px] leading-relaxed">
            No contentions yet. Right-click the first cell of an argument and choose <b>Mark as contention</b> (Alt+5). Everything below it on that tab, up to the next one, belongs to it.
          </div>
        )}
        <div className="space-y-1">{order.map((it, i) => row(it, i, false))}</div>
        <div
          className={cls('mx-1 mt-1 h-6 rounded-md transition-colors', drag && 'border border-dashed bd', over === '__end' && 'bg-[var(--focus-bg)]')}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            setOver('__end');
          }}
          onDrop={() => {
            if (drag) dropBefore(drag, null);
            setDrag(null);
            setOver(null);
          }}
          data-testid="org-end"
        />
        <div
          className={cls('mt-3 rounded-lg border bd', over === '__out' && 'border-[var(--accent)] bg-[var(--focus-bg)]')}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            setOver('__out');
          }}
          onDrop={() => {
            if (drag) goOut(drag, true);
            setDrag(null);
            setOver(null);
          }}
          data-testid="org-out"
        >
          <button className="t2 flex w-full items-center gap-1.5 px-3 py-2 text-[12px] font-semibold uppercase tracking-wide" onClick={() => setShowOut(!showOut)}>
            <span className={cls('transition-transform', !showOut && '-rotate-90')}>
              <Icon.down />
            </span>
            Not going for <span className="t3 font-normal normal-case tracking-normal">· drag here to leave out</span>
          </button>
          {showOut && <div className="space-y-1 px-1 pb-1">{notGoing.length ? notGoing.map((it) => row(it, null, true)) : <div className="t3 px-2 pb-2 text-[12px]">Nothing left out.</div>}</div>}
        </div>
      </div>
    </DockFrame>
  );
}

function ItemRow(p: {
  it: OrgItem;
  idx: number | null;
  isOut: boolean;
  editor: FlowEditor;
  analyses: SheetAnalysis[];
  selected: boolean;
  expanded: boolean;
  dragOver: boolean;
  fontSize: number;
  hideDropped: boolean;
  onToggle: () => void;
  onUp: () => void;
  onDown: () => void;
  canUp: boolean;
  canDown: boolean;
  onOut: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
}) {
  const { it, editor } = p;
  const g = it.group;
  const sideColor = it.side === 'aff' ? 'var(--aff)' : it.side === 'con' ? 'var(--con)' : 'var(--text-3)';
  const name = it.kind === 'weighing' ? '' : g ? (g.kind === 'contention' ? g.name : '') : '';
  const rename = async () => {
    if (!g) return;
    if (g.kind === 'contention' && g.markerId) await renameContention(editor, g.markerId);
    else {
      const v = await promptDialog(`Rename “${g.name}” (${g.sheetName} tab)`, g.name, 'Rename');
      if (v) renameUnsorted(editor.doc, g.sheetId, v);
    }
  };
  return (
    <div
      data-item={it.id}
      className={cls('rounded-lg border transition-colors', p.selected ? 'border-[var(--accent)]' : 'bd', p.dragOver && 'shadow-[0_-3px_0_0_var(--accent)]', p.isOut && 'opacity-70')}
      onDragOver={p.onDragOver}
      onDrop={p.onDrop}
      data-testid={p.isOut ? 'org-out-item' : 'org-item'}
    >
      <div
        className="group flex cursor-pointer items-center gap-2 px-2 py-1.5"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', it.id);
          p.onDragStart();
        }}
        onDragEnd={p.onDragEnd}
        onClick={p.onToggle}
      >
        <span className="t3 cursor-grab" title="Drag to reorder">
          <Icon.grip />
        </span>
        <span className="t3 w-4 text-right font-mono text-[11px]">{p.idx !== null ? p.idx + 1 : ''}</span>
        {g?.kind === 'contention' && <span className="h-3 w-1 shrink-0 rounded-full" style={{ background: contColor(g.number) }} />}
        <span className="shrink-0 text-[12px] font-semibold" style={{ color: it.kind === 'weighing' ? 'var(--accent)' : sideColor }} data-testid="org-label">
          {it.label}
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
        <span className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
          {g && (
            <button className="btn !p-1" title="Rename" onClick={rename}>
              <Icon.edit />
            </button>
          )}
          {!p.isOut && (
            <>
              <button className="btn !p-1" title="Move up (Shift+↑)" onClick={p.onUp} disabled={!p.canUp} data-testid="org-up">
                <Icon.up />
              </button>
              <button className="btn !p-1" title="Move down (Shift+↓)" onClick={p.onDown} disabled={!p.canDown} data-testid="org-down">
                <Icon.down />
              </button>
            </>
          )}
          <button className="btn !px-1.5 !py-0.5 text-[11px]" title={p.isOut ? 'Back into the speech' : 'Not going for (N)'} onClick={p.onOut} data-testid="org-toggle-out">
            {p.isOut ? 'Restore' : 'Not going'}
          </button>
        </span>
      </div>
      {p.expanded && (
        <div className="border-t bd px-3 py-2" onClick={(e) => e.stopPropagation()}>
          {it.kind === 'weighing' ? (
            <WeighingBody editor={editor} analyses={p.analyses} fontSize={p.fontSize} hideDropped={p.hideDropped} />
          ) : (
            g && (
              <>
                <button
                  className="btn btn-outline mb-2 !py-1 text-[12px]"
                  onClick={() => {
                    const id = g.markerId ?? g.cellIds[0];
                    if (id) editor.reveal(id);
                  }}
                  data-testid="org-jump"
                >
                  Jump to this contention on the flow
                </button>
                <Thread nodes={buildThread(p.analyses.find((a) => a.sheet.id === g.sheetId)!, g.id)} fontSize={p.fontSize} hideDropped={p.hideDropped} title={`${groupTitle(g)} · ${g.sheetName} tab`} />
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}

/** Read-only, indented thread: each cell with its responses beneath it, tagged with its speech. */
function Thread({ nodes, fontSize, hideDropped, title }: { nodes: ThreadNode[]; fontSize: number; hideDropped: boolean; title?: string }) {
  if (!nodes.length) return <div className="t3 text-[12.5px]">Nothing written here yet.</div>;
  const render = (list: ThreadNode[], depth: number): JSX.Element[] =>
    list.flatMap((t) => {
      if (hideDropped && t.mark === 'dropped') return render(t.children, depth);
      return [
        <div key={t.id} data-testid="thread-cell" data-dropped={t.mark === 'dropped' || undefined}>
          <div className={cls('flex items-baseline gap-2 py-[3px]', t.mark === 'dropped' && 'opacity-45')} style={{ paddingLeft: depth * 18, fontSize, lineHeight: 1.45 }}>
            <span
              className="shrink-0 rounded px-1 font-mono text-[0.62em] font-bold"
              style={{ color: t.side === 'aff' ? 'var(--aff)' : 'var(--con)', background: t.side === 'aff' ? 'var(--aff-soft)' : 'var(--con-soft)' }}
            >
              {t.col}
            </span>
            <span className={cls('min-w-0 whitespace-pre-wrap break-words', t.mark === 'dropped' && 'line-through', t.ext && 't3')}>{t.text}</span>
            <span className="flex shrink-0 gap-1 self-center">
              {t.mark && MARK_CHIP[t.mark] && (
                <span className="rounded px-1 text-[10px] font-bold uppercase" style={{ color: MARK_CHIP[t.mark][1], border: `1px solid ${MARK_CHIP[t.mark][1]}` }}>
                  {MARK_CHIP[t.mark][0]}
                </span>
              )}
              {t.call && <span className={cls('call-pill rounded px-1 text-[10px] font-bold', `call-${t.call}`)}>Call</span>}
              {t.ask && <span className={cls('ask-pill rounded px-1 text-[10px] font-bold', `ask-${t.ask}`)}>Ask</span>}
            </span>
          </div>
          {render(t.children, depth + 1)}
        </div>,
      ];
    });
  return (
    <div data-testid="thread">
      {title && <div className="t3 mb-1 text-[11px] font-semibold uppercase tracking-wide">{title}</div>}
      {render(nodes, 0)}
    </div>
  );
}

/** The weighing item: free notes, plus the Weighing tab in the same condensed form. */
function WeighingBody({ editor, analyses, fontSize, hideDropped }: { editor: FlowEditor; analyses: SheetAnalysis[]; fontSize: number; hideDropped: boolean }) {
  const doc = editor.doc;
  const [show, setShow] = useState(false);
  const note = weighNote(doc);
  const extras = analyses.filter((a) => a.sheet.kind === 'extra');
  const tab = weighingTab(analyses, orgRoot(doc).get('weighTab'));
  return (
    <div className="space-y-2">
      {note && <YTextInput doc={doc} ytext={note} multiline minHeight={90} placeholder="Weighing notes for this speech…" testid="weigh-note" style={{ fontSize: Math.max(13, fontSize - 2) }} />}
      <div className="flex items-center gap-2">
        <button className={cls('btn !py-1 text-[12px]', show ? 'btn-primary' : 'btn-outline')} onClick={() => setShow(!show)} disabled={!tab} data-testid="show-weighing">
          {show ? 'Hide weighing tab' : 'Show weighing tab'}
        </button>
        {extras.length > 1 && (
          <select className="input !w-auto !py-1 text-[12px]" value={tab?.sheet.id ?? ''} onChange={(e) => setWeighTab(doc, e.target.value || null)} data-testid="weigh-tab">
            {!tab && <option value="">Pick a tab…</option>}
            {extras.map((a) => (
              <option key={a.sheet.id} value={a.sheet.id}>
                {a.sheet.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {!tab && <div className="t3 text-[12px]">No weighing tab yet. Add one with the + next to the tabs (Weighing), then it shows here.</div>}
      {show && tab && <Thread nodes={buildThread(tab, null)} fontSize={fontSize} hideDropped={hideDropped} title={`${tab.sheet.name} tab`} />}
    </div>
  );
}

export { WEIGHING_ITEM };
