import type { DockPanel, FlowEditor } from '../lib/editor';
import { DockFrame } from './Dock';
import { HistoryPanel } from './History';
import { ChatPanel } from './Chat';
import { ExtensionsPanel } from './Extensions';
import { TrackerPanel } from './Tracker';
import { EvidencePanel } from './Evidence';
import { OrganizerPanel } from './Organizer';
import { CrossfirePanel } from './Crossfire';

export function DockPanels({ editor, kind, panel }: { editor: FlowEditor; kind: 'flow' | 'template'; panel: DockPanel }) {
  const close = () => editor.dock.set(null);
  if (panel === 'org') return <OrganizerPanel editor={editor} onClose={close} />;
  if (panel === 'cx') return <CrossfirePanel editor={editor} onClose={close} />;
  if (panel === 'history') return <HistoryPanel editor={editor} onClose={close} />;
  if (panel === 'chat') return <ChatPanel editor={editor} onClose={close} />;
  if (panel === 'evidence') return <EvidencePanel editor={editor} onClose={close} />;
  if (panel === 'tracker') return <TrackerPanel editor={editor} onClose={close} />;
  if (panel === 'ext') return <ExtensionsPanel editor={editor} kind={kind} onClose={close} />;
  return (
    <DockFrame title={panel} onClose={close}>
      <div className="t3 p-5 text-sm">Coming up.</div>
    </DockFrame>
  );
}
