import { entriesMap, homeIndex, knownTopics, readEntries } from '../lib/room';
import { useY } from '../lib/yhooks';
import { promptDialog } from './ui';

const NEW = '\u0000new';

/** Pick the round's topic from topics already used on my dashboard, or add a new one. */
export function TopicPicker({ value, onChange, testid }: { value: string; onChange: (t: string | null) => void; testid?: string }) {
  const index = homeIndex().doc;
  useY(entriesMap(index), true);
  const topics = knownTopics(readEntries(index));
  const options = value && !topics.some((t) => t.toLowerCase() === value.toLowerCase()) ? [value, ...topics] : topics;
  return (
    <select
      className="input"
      value={value}
      data-testid={testid ?? 'topic'}
      onChange={async (e) => {
        const v = e.target.value;
        if (v !== NEW) return onChange(v || null);
        const t = await promptDialog('New topic', '', 'Add topic', 'e.g. Resolved: The US should ban TikTok');
        if (t) onChange(t);
      }}
    >
      <option value="">No topic</option>
      {options.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
      <option value={NEW}>+ New topic…</option>
    </select>
  );
}
