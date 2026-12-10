import { describe, expect, it } from 'vitest';
import { analyzeSheet, buildThread, defaultContentionName, groupTitle, moveInOrder, organize, type CColumn, type CNode, type CSheet } from './contentions';

const A = 'aff' as const;
const N = 'con' as const;
// Aff tab when Aff speaks first: AC NR AS NS AFF NFF
const AFF_COLS: CColumn[] = [
  { key: 'C1', side: A, short: 'AC' },
  { key: 'R2', side: N, short: 'NR' },
  { key: 'S1', side: A, short: 'AS' },
  { key: 'S2', side: N, short: 'NS' },
  { key: 'F1', side: A, short: 'AFF' },
  { key: 'F2', side: N, short: 'NFF' },
];
const CON_COLS: CColumn[] = [
  { key: 'C2', side: N, short: 'NC' },
  { key: 'R1', side: A, short: 'AR' },
  { key: 'R2', side: N, short: 'NR' },
  { key: 'S1', side: A, short: 'AS' },
];
const EXTRA_COLS: CColumn[] = [
  { key: 'C1', side: A, short: 'AC' },
  { key: 'C2', side: N, short: 'NC' },
  { key: 'R1', side: A, short: 'AR' },
  { key: 'R2', side: N, short: 'NR' },
];

type O = Partial<Omit<CNode, 'id' | 'children'>>;
const n = (id: string, children: CNode[] = [], o: O = {}): CNode => ({ id, text: id, children, ...o });
const m = (id: string, name: string, children: CNode[] = [], o: O = {}) => n(id, children, { ...o, cont: name });
const blank = (id: string, children: CNode[]) => n(id, children, { empty: true, text: '' });
const sheet = (roots: CNode[], cols = AFF_COLS, kind: CSheet['kind'] = 'aff', extra: Partial<CSheet> = {}): CSheet => ({ id: 's1', name: kind === 'aff' ? 'Aff' : kind === 'con' ? 'Con' : 'Weighing', kind, columns: cols, roots, ...extra });
const groups = (s: CSheet) => analyzeSheet(s).groups.map((g) => `${groupTitle(g)}=[${g.cellIds.join(',')}]`);

describe('rows and membership', () => {
  it('a marker covers its row and every row below, until the next marker', () => {
    const s = sheet([n('A'), m('B', 'Econ'), n('C'), m('D', 'Climate'), n('E')]);
    expect(groups(s)).toEqual(['Unsorted=[A]', 'C1: Econ=[B,C]', 'C2: Climate=[D,E]']);
  });

  it('responses in later columns belong to the row they start on', () => {
    // A has two responses: r1 (row 0, shares A's row) and r2 (row 1); C is row 2.
    const s = sheet([m('A', 'Econ', [n('r1', [n('s1')]), n('r2')]), m('C', 'Health')]);
    const a = analyzeSheet(s);
    expect(a.rowCount).toBe(3);
    expect(groups(s)).toEqual(['C1: Econ=[A,r1,s1,r2]', 'C2: Health=[C]']);
  });

  it('a marker on a later response splits the argument it answers', () => {
    // A starts on row 0 (stays above); the 2nd response r2 (row 1) starts the new contention.
    const s = sheet([m('A', 'Econ', [n('r1'), m('r2', 'Turn', [n('x')])]), n('C')]);
    expect(groups(s)).toEqual(['C1: Econ=[A,r1]', 'C2: Turn=[r2,x,C]']);
  });

  it('a marker on a first response shares its parent row, so the parent joins it', () => {
    const s = sheet([n('Z'), n('A', [m('r1', 'Odd', [n('x')]), n('r2')])]);
    expect(groups(s)).toEqual(['Unsorted=[Z]', 'C1: Odd=[A,r1,x,r2]']);
  });

  it('a row that starts in a later column (blank placeholder before it) can be a contention', () => {
    const s = sheet([n('A'), blank('p', [m('off', 'Off: tradeoff', [n('ans')])])]);
    expect(groups(s)).toEqual(['Unsorted=[A]', 'C1: Off: tradeoff=[off,ans]']);
  });

  it('two markers on the same start row: the outermost wins', () => {
    const s = sheet([m('A', 'Outer', [m('r1', 'Inner')])]);
    expect(groups(s)).toEqual(['C1: Outer=[A,r1]']);
  });

  it('no Unsorted group when nothing with text is above the first marker', () => {
    expect(groups(sheet([blank('p', []), m('A', 'Econ')]))).toEqual(['C1: Econ=[A]']);
    expect(groups(sheet([n('A'), n('B')]))).toEqual(['Unsorted=[A,B]']);
    expect(groups(sheet([]))).toEqual([]);
  });

  it('Unsorted can be renamed per tab', () => {
    expect(groups(sheet([n('A'), m('B', 'X')], AFF_COLS, 'aff', { unsortedName: 'Framework' }))).toEqual(['Framework=[A]', 'C1: X=[B]']);
  });

  it('membership is derived: inserting a row between markers joins the contention above', () => {
    const before = sheet([m('A', 'One'), m('B', 'Two')]);
    const after = sheet([m('A', 'One'), n('new'), m('B', 'Two')]);
    expect(groups(before)).toEqual(['C1: One=[A]', 'C2: Two=[B]']);
    expect(groups(after)).toEqual(['C1: One=[A,new]', 'C2: Two=[B]']);
  });

  it('unmarking merges into the contention above (or Unsorted)', () => {
    expect(groups(sheet([m('A', 'One'), n('B'), n('C')]))).toEqual(['C1: One=[A,B,C]']);
    expect(groups(sheet([n('A'), n('B')]))).toEqual(['Unsorted=[A,B]']);
  });

  it('numbering follows grid order, not the order markers were added', () => {
    const s = sheet([m('A', 'First in grid'), m('B', 'Second')]);
    expect(analyzeSheet(s).groups.map((g) => g.number)).toEqual([1, 2]);
  });

  it('cells past the last column are ignored', () => {
    const s = sheet([m('A', 'X', [n('b', [n('c', [n('d', [n('e')])])])])], CON_COLS, 'con');
    expect(groups(s)).toEqual(['C1: X=[A,b,c,d]']);
  });

  it('side: Aff/Con tabs are that team; extra tabs use the marked column', () => {
    const aff = analyzeSheet(sheet([m('A', 'x')]));
    const con = analyzeSheet(sheet([m('A', 'x')], CON_COLS, 'con'));
    const extra = analyzeSheet(sheet([m('A', 'aff weigh'), blank('p', [m('B', 'con weigh')])], EXTRA_COLS, 'extra'));
    expect([aff.groups[0].side, con.groups[0].side, ...extra.groups.map((g) => g.side)]).toEqual(['aff', 'con', 'aff', 'con']);
  });
});

describe('condensed thread', () => {
  it('nests responses with speech tags, only the group’s cells', () => {
    const s = sheet([m('A', 'Econ', [n('r1', [n('s1')], { mark: 'extended' }), m('r2', 'Turn')])]);
    const a = analyzeSheet(s);
    const t = buildThread(a, 'c:A');
    expect(t.map((x) => [x.id, x.col, x.children.map((c) => [c.id, c.col, c.mark, c.children.map((g) => g.col)])])).toEqual([['A', 'AC', [['r1', 'NR', 'extended', ['AS']]]]]);
    expect(buildThread(a, 'c:r2').map((x) => [x.id, x.col])).toEqual([['r2', 'NR']]);
  });
  it('skips placeholders and lifts their responses', () => {
    const a = analyzeSheet(sheet([blank('p', [m('off', 'Off', [n('ans')])])]));
    expect(buildThread(a, 'c:off').map((x) => [x.id, x.col, x.children.map((c) => c.col)])).toEqual([['off', 'NR', ['AS']]]);
  });
  it('null group = whole tab', () => {
    const a = analyzeSheet(sheet([n('A'), m('B', 'x', [n('c')])]));
    expect(buildThread(a, null).map((x) => x.id)).toEqual(['A', 'B']);
  });
});

describe('organizer order', () => {
  const affTab = analyzeSheet(sheet([n('u'), m('a1', 'Econ'), m('a2', 'Health')]));
  const conTab = analyzeSheet({ ...sheet([m('c1', 'Trade')], CON_COLS, 'con'), id: 's2' });
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

  it('default: ours in grid order, then theirs, then weighing', () => {
    const { order } = organize([affTab, conTab], 'con', [], new Set());
    expect(ids(order)).toEqual(['c:c1', 'u:s1', 'c:a1', 'c:a2', 'w']);
    expect(order.map((x) => x.label)).toEqual(['Our C1', 'Unsorted (Aff tab)', 'Their C1', 'Their C2', 'Weighing']);
  });
  it('a stored order wins; new items append; removed ones drop out', () => {
    const { order } = organize([affTab, conTab], 'aff', ['c:a2', 'w', 'c:gone', 'c:c1'], new Set());
    expect(ids(order)).toEqual(['c:a2', 'w', 'c:c1', 'u:s1', 'c:a1']);
  });
  it('"Not going for" items leave the order but keep their place', () => {
    const r = organize([affTab, conTab], 'aff', [], new Set(['c:a1']));
    expect(ids(r.order)).toEqual(['u:s1', 'c:a2', 'c:c1', 'w']);
    expect(ids(r.notGoing)).toEqual(['c:a1']);
  });
  it('My side unset: neutral labels', () => {
    expect(organize([affTab, conTab], null, [], new Set()).order.map((x) => x.label)).toEqual(['Unsorted (Aff tab)', 'Aff C1', 'Aff C2', 'Con C1', 'Weighing']);
  });
  it('moveInOrder places an item before another or at the end', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(moveInOrder(['a', 'b', 'c'], 'a', null)).toEqual(['b', 'c', 'a']);
  });
});

describe('names', () => {
  it('prefills from the cell text, trimmed at a word', () => {
    expect(defaultContentionName('  Economy   collapses ')).toBe('Economy collapses');
    expect(defaultContentionName('C1: the economy collapses because tariffs raise input costs for manufacturers')).toBe('C1: the economy collapses because…');
  });
});
