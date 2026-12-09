import { useMemo, useState } from 'react';
import { entriesMap, homeIndex, knownTopics, readEntries } from '../lib/room';
import { breakdown, byTopic, forTopic, games, winPct, type Breakdown, type Record, type StatRound } from '../lib/stats';
import { useStore } from '../lib/store';
import { useY } from '../lib/yhooks';
import { cls } from '../lib/util';
import { HomeHeader } from './Room';

const pct = (r: Record) => {
  const p = winPct(r);
  return p === null ? '–' : `${Math.round(p * 100)}%`;
};

function RecordText({ r, big }: { r: Record; big?: boolean }) {
  return (
    <span className={cls('font-semibold tabular-nums', big ? 'text-[34px] leading-none' : 'text-[20px]')}>
      {r.w}–{r.l}
    </span>
  );
}

/** Win share bar (green = wins). */
function Bar({ r }: { r: Record }) {
  const p = winPct(r);
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--panel-2)]">
      {p !== null && <div className="h-full rounded-full" style={{ width: `${p * 100}%`, background: 'var(--ext)' }} />}
    </div>
  );
}

function Card({ label, r, color, hint }: { label: string; r: Record; color?: string; hint?: string }) {
  return (
    <div className="panel rounded-xl p-4" data-testid={`stat-${label}`}>
      <div className="t2 flex items-center gap-1.5 text-[12.5px] font-medium">
        {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
        {label}
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <RecordText r={r} />
        <span className="t2 text-[13px] tabular-nums">{pct(r)}</span>
      </div>
      <Bar r={r} />
      {hint && <div className="t3 mt-1.5 text-[11.5px]">{hint}</div>}
    </div>
  );
}

function Cell({ r }: { r: Record }) {
  return (
    <td className="px-4 py-3 text-center">
      <div className="font-semibold tabular-nums">
        {r.w}–{r.l}
      </div>
      <div className="t3 text-[11.5px] tabular-nums">{games(r) ? pct(r) : 'no rounds'}</div>
    </td>
  );
}

function Grid({ b }: { b: Breakdown }) {
  return (
    <div className="panel overflow-hidden rounded-xl">
      <table className="w-full text-[13px]" data-testid="stat-grid">
        <thead>
          <tr className="t2 border-b bd text-[12px]">
            <th className="px-4 py-2.5 text-left font-medium">Side × speaking order</th>
            <th className="px-4 py-2.5 font-medium">Spoke 1st</th>
            <th className="px-4 py-2.5 font-medium">Spoke 2nd</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b bd">
            <td className="px-4 py-3 font-medium">
              <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: 'var(--aff)' }} />
              Pro / Aff
            </td>
            <Cell r={b.grid.affFirst} />
            <Cell r={b.grid.affSecond} />
          </tr>
          <tr>
            <td className="px-4 py-3 font-medium">
              <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: 'var(--con)' }} />
              Con
            </td>
            <Cell r={b.grid.conFirst} />
            <Cell r={b.grid.conSecond} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const rec = (r: Record) => (games(r) ? `${r.w}–${r.l}` : '–');

export function StatsPage() {
  const index = homeIndex();
  const status = useStore(index.status);
  useY(entriesMap(index.doc), true);
  // rounds I judged never count toward our record
  const entries = readEntries(index.doc).filter((e) => e.kind === 'flow' && !e.judging);
  const rounds: StatRound[] = useMemo(
    () => entries.map((e) => ({ side: e.round.side, mode: e.mode, result: e.round.result, topic: e.round.topic })),
    [JSON.stringify(entries.map((e) => [e.round.side, e.mode, e.round.result, e.round.topic]))],
  );
  const topics = knownTopics(entries);
  const [topic, setTopic] = useState<string | null>(null);
  const b = breakdown(forTopic(rounds, topic));
  const rows = byTopic(rounds);
  const decided = games(b.overall);

  return (
    <div className="flex h-full flex-col">
      <HomeHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-auto px-6 py-8">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">Stats</h1>
            <p className="t2 mt-1 text-[13px]">Win/loss from the Round info on the flows in your dashboard (Result, My side, Topic) and each flow's speaking order. Rounds you judged aren't counted.</p>
          </div>
          <select className="input !w-auto max-w-[320px]" value={topic ?? ''} onChange={(e) => setTopic(e.target.value || null)} data-testid="stats-topic">
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {!status.loaded ? (
          <div className="panel h-40 animate-pulse rounded-xl" />
        ) : decided === 0 ? (
          <div className="panel flex flex-col items-center rounded-xl px-6 py-16 text-center" data-testid="stats-empty">
            <div className="text-[15px] font-semibold">No decided rounds{topic ? ' on this topic' : ''} yet</div>
            <div className="t2 mt-1 max-w-md text-[13px]">
              Open a flow's Round info (Alt+I) and set <b>Result</b> and <b>My side</b> (and a Topic). Stats update as you fill them in.
              {b.pending > 0 && ` ${b.pending} round${b.pending > 1 ? 's are' : ' is'} still pending.`}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="panel flex items-center gap-8 rounded-xl p-5" data-testid="stat-overall">
              <div>
                <div className="t2 text-[12.5px] font-medium">{topic ? `Overall on “${topic}”` : 'Overall'}</div>
                <div className="mt-2 flex items-baseline gap-3">
                  <RecordText r={b.overall} big />
                  <span className="t2 text-[15px] tabular-nums">{pct(b.overall)}</span>
                </div>
              </div>
              <div className="flex-1">
                <Bar r={b.overall} />
                <div className="t3 mt-2 text-[12px]">
                  {decided} decided round{decided > 1 ? 's' : ''}
                  {b.pending > 0 && ` · ${b.pending} pending`}
                  {b.noSide > 0 && ` · ${b.noSide} without My side (counted here only)`}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-4">
              <Card label="Pro / Aff" r={b.aff} color="var(--aff)" />
              <Card label="Con" r={b.con} color="var(--con)" />
              <Card label="Spoke 1st" r={b.first} />
              <Card label="Spoke 2nd" r={b.second} />
            </div>
            <Grid b={b} />
          </div>
        )}

        {status.loaded && topic === null && rows.some((r) => games(r.stats.overall)) && (
          <div className="mt-8">
            <h2 className="mb-3 text-[15px] font-semibold">By topic</h2>
            <div className="panel overflow-hidden rounded-xl">
              <table className="w-full text-[13px]" data-testid="stat-topics">
                <thead>
                  <tr className="t2 border-b bd text-[12px]">
                    <th className="px-4 py-2.5 text-left font-medium">Topic</th>
                    <th className="px-3 py-2.5 font-medium">Overall</th>
                    <th className="px-3 py-2.5 font-medium">Pro / Aff</th>
                    <th className="px-3 py-2.5 font-medium">Con</th>
                    <th className="px-3 py-2.5 font-medium">1st</th>
                    <th className="px-3 py-2.5 font-medium">2nd</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => games(r.stats.overall))
                    .map((r) => (
                      <tr
                        key={r.topic || '(none)'}
                        className={cls('border-b bd last:border-0', r.topic && 'cursor-pointer hover:bg-[var(--hover-bg)]')}
                        onClick={() => r.topic && setTopic(r.topic)}
                        data-testid="topic-row"
                      >
                        <td className="max-w-[360px] truncate px-4 py-2.5">{r.topic || <span className="t3">No topic set</span>}</td>
                        <td className="px-3 py-2.5 text-center font-semibold tabular-nums">
                          {rec(r.stats.overall)} <span className="t3 font-normal">{pct(r.stats.overall)}</span>
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums">{rec(r.stats.aff)}</td>
                        <td className="px-3 py-2.5 text-center tabular-nums">{rec(r.stats.con)}</td>
                        <td className="px-3 py-2.5 text-center tabular-nums">{rec(r.stats.first)}</td>
                        <td className="px-3 py-2.5 text-center tabular-nums">{rec(r.stats.second)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
