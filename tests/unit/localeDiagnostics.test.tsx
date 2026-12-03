import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelCard } from '../../src/features/settings/ModelCard';
import { setLanguage } from '../../src/i18n/locale';
import { createGuidedSetup, type SetupBoundary } from '../../src/features/onboarding/guidedSetup';
import { setupTies } from '../../src/features/onboarding/SetupThread';
import { PracticeStep } from '../../src/features/onboarding/PracticeStep';
import { attachRecorder, resetRecorderStore, setRecorderStatus, useRecorderStatus } from '../../src/features/settings/recorderStore';
import type { ShortcutBoundPayload } from '../../src/services/shortcut/bindingEvents';

const bus = vi.hoisted(() => ({ handler: null as ((payload: ShortcutBoundPayload) => void) | null }));
vi.mock('../../src/services/shortcut/bindingEvents', () => ({
  listenShortcutBound: async (handler: (payload: ShortcutBoundPayload) => void) => { bus.handler = handler; return () => {}; },
  queryShortcutBound: () => {},
}));
afterEach(() => { resetRecorderStore(); setLanguage('en'); });
function RecorderState() { return <output data-testid="recorder-state">{useRecorderStatus()?.kind}</output>; }

describe('localized diagnostics and stable semantic identities', () => {
  it('frames a practice capture diagnostic without changing its native detail', () => {
    setLanguage('es');
    render(<PracticeStep heading={createRef()} field={createRef()} mode="hold" holdDone={false} tapDone={false}
      ready look="trouble" status="Native capture [synthetic-43]" busy={false} attempted shortcut="Ctrl + Space"
      onRetry={() => {}} onCheck={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Detalle técnico: Native capture [synthetic-43]');
  });
  it('frames an unknown native model diagnostic without translating its technical token', () => {
    setLanguage('fr');
    render(<ModelCard model={{ id: 'synthetic-engine', label: 'Synthetic Engine', sizeBytes: 1, status: 'missing', supported: false, unavailableReason: 'Engine unavailable [synthetic-42]' }} selected={false} progress={null} failure={undefined} onSelect={() => {}} onDownload={() => {}} onCancel={() => {}} />);
    expect(screen.getByText('Détail technique : Engine unavailable [synthetic-42]')).toBeVisible();
  });
  it('localizes the written shortcut on the setup spine while keeping shortcut tokens canonical', () => {
    setLanguage('fr');
    const io = { native: false } as SetupBoundary;
    const state = createGuidedSetup(io, () => 'whisper-base.en', () => 'Ctrl + Shift + Space').getSnapshot();
    expect(setupTies(state, 'Ctrl + Shift + Space')[1][0].shows).toBe('⌃⇧Espace');
  });
  it('recognizes a saved shortcut by kind and combo rather than its display sentence', async () => {
    render(<RecorderState />);
    attachRecorder('Ctrl + Space', () => {});
    await act(async () => {});
    act(() => setRecorderStatus({ kind: 'saved', combo: 'Ctrl + Space', tone: 'ok', text: 'Raccourci enregistré.' }));
    act(() => bus.handler!({ shortcut: 'Ctrl + Space', ok: false, active: null }));
    expect(screen.getByTestId('recorder-state')).toHaveTextContent('none-active');
  });
});
