// Win/loss breakdowns from the dashboard's round info (pure; unit-tested).
//
// A round counts once it has a Result of Win or Loss. Side = "My side" from Round info
// (Aff = Pro). Speaking order = whether my side spoke first, from the flow's Aff-first /
// Con-first setting. Rounds without My side count toward the overall record and topic only.
import type { Mode, Side } from './model';
import type { Result } from './round';

export interface StatRound {
  side: Side | '';
  mode: Mode; // which side spoke first
  result: Result | '';
  topic: string;
}
export interface Record {
  w: number;
  l: number;
}
export interface Breakdown {
  overall: Record;
  aff: Record;
  con: Record;
  first: Record;
  second: Record;
  grid: { affFirst: Record; affSecond: Record; conFirst: Record; conSecond: Record };
  pending: number; // no result yet
  noSide: number; // decided, but My side not set (only in overall)
}

const rec = (): Record => ({ w: 0, l: 0 });
export const games = (r: Record) => r.w + r.l;
export const winPct = (r: Record): number | null => (games(r) ? r.w / games(r) : null);

export function breakdown(rounds: StatRound[]): Breakdown {
  const b: Breakdown = {
    overall: rec(),
    aff: rec(),
    con: rec(),
    first: rec(),
    second: rec(),
    grid: { affFirst: rec(), affSecond: rec(), conFirst: rec(), conSecond: rec() },
    pending: 0,
    noSide: 0,
  };
  for (const r of rounds) {
    if (r.result !== 'win' && r.result !== 'loss') {
      b.pending++;
      continue;
    }
    const k = r.result === 'win' ? 'w' : 'l';
    b.overall[k]++;
    if (!r.side) {
      b.noSide++;
      continue;
    }
    const first = r.mode === r.side;
    b[r.side][k]++;
    b[first ? 'first' : 'second'][k]++;
    b.grid[`${r.side}${first ? 'First' : 'Second'}` as keyof Breakdown['grid']][k]++;
  }
  return b;
}

const norm = (t: string) => t.trim().toLowerCase();

/** Rounds for one topic (case-insensitive); null = all topics. */
export function forTopic(rounds: StatRound[], topic: string | null): StatRound[] {
  return topic === null ? rounds : rounds.filter((r) => norm(r.topic) === norm(topic));
}

/** One row per topic (rounds without a topic grouped as ''), most rounds first. */
export function byTopic(rounds: StatRound[]): { topic: string; stats: Breakdown; rounds: number }[] {
  const groups = new Map<string, { label: string; list: StatRound[] }>();
  for (const r of rounds) {
    const k = norm(r.topic);
    const g = groups.get(k) ?? { label: r.topic.trim(), list: [] };
    g.list.push(r);
    groups.set(k, g);
  }
  return [...groups.values()]
    .map((g) => ({ topic: g.label, stats: breakdown(g.list), rounds: g.list.length }))
    .sort((a, b) => (a.topic === '' ? 1 : b.topic === '' ? -1 : games(b.stats.overall) - games(a.stats.overall) || a.topic.localeCompare(b.topic)));
}
