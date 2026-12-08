import { describe, expect, it } from 'vitest';
import { breakdown, byTopic, forTopic, winPct, type StatRound } from './stats';

const R = (side: StatRound['side'], mode: StatRound['mode'], result: StatRound['result'], topic = 'TikTok'): StatRound => ({ side, mode, result, topic });

describe('breakdown', () => {
  const rounds = [
    R('aff', 'aff', 'win'), // Aff, spoke 1st
    R('aff', 'con', 'loss'), // Aff, spoke 2nd
    R('con', 'aff', 'win'), // Con, spoke 2nd
    R('con', 'con', 'win'), // Con, spoke 1st
    R('con', 'con', 'loss'), // Con, spoke 1st
    R('aff', 'aff', 'pending'),
    R('aff', 'aff', ''),
    R('', 'aff', 'win'), // side not set
  ];
  const b = breakdown(rounds);
  it('overall counts every decided round', () => expect(b.overall).toEqual({ w: 4, l: 2 }));
  it('splits Pro/Aff vs Con', () => {
    expect(b.aff).toEqual({ w: 1, l: 1 });
    expect(b.con).toEqual({ w: 2, l: 1 });
  });
  it('splits speaking 1st vs 2nd from my side and the flow mode', () => {
    expect(b.first).toEqual({ w: 2, l: 1 });
    expect(b.second).toEqual({ w: 1, l: 1 });
  });
  it('fills the side × order grid', () => {
    expect(b.grid).toEqual({ affFirst: { w: 1, l: 0 }, affSecond: { w: 0, l: 1 }, conFirst: { w: 1, l: 1 }, conSecond: { w: 1, l: 0 } });
  });
  it('reports pending and missing-side rounds', () => {
    expect(b.pending).toBe(2);
    expect(b.noSide).toBe(1);
  });
  it('win percentage, null with no games', () => {
    expect(winPct({ w: 3, l: 1 })).toBe(0.75);
    expect(winPct({ w: 0, l: 0 })).toBeNull();
  });
});

describe('topics', () => {
  const rounds = [R('aff', 'aff', 'win', 'TikTok'), R('con', 'aff', 'loss', 'tiktok '), R('aff', 'con', 'win', 'NATO'), R('con', 'con', 'win', '')];
  it('filters one topic case-insensitively', () => {
    expect(forTopic(rounds, 'TIKTOK')).toHaveLength(2);
    expect(forTopic(rounds, null)).toHaveLength(4);
  });
  it('groups by topic, most games first, untagged last', () => {
    expect(byTopic(rounds).map((t) => [t.topic, t.stats.overall])).toEqual([
      ['TikTok', { w: 1, l: 1 }],
      ['NATO', { w: 1, l: 0 }],
      ['', { w: 1, l: 0 }],
    ]);
  });
});
