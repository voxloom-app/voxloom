import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { act, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { Sidebar } from '../../src/app/shell/Sidebar';
import { PrivacyTab } from '../../src/features/settings/PrivacyTab';
import type { UpdateView } from '../../src/features/updates/useUpdates';
import { renderWithApp } from './testUtils';

let label: string;
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ label }) }));

const available = {
  revision: 1, automatic: true, phase: 'available', version: '0.8.0',
  notes: '<img src="invalid"> {version} $&', progress: null, busy: false, manual: false,
} satisfies UpdateView;
let status: UpdateView | null;
let respond: () => Promise<UpdateView | null>;
const event = 'voxloom-update-changed';
const actions = () => vi.mocked(invoke).mock.calls.filter(([name]) => name === 'update_action').map(([, args]) => args);
const rail = () => within(screen.getByRole('complementary'));
const settings = () => within(screen.getByRole('main'));
const button = (name: string) => rail().getByRole('button', { name });
const click = (el: HTMLElement) => act(async () => el.click());

async function change(next: UpdateView | null) {
  status = next;
  const handler = vi.mocked(listen).mock.calls.find(([name]) => name === event)![1];
  await act(async () => handler({ event, id: 1, payload: { ...available, version: 'forged', revision: 999 } }));
}

function mount() {
  return renderWithApp(<>
    <Sidebar onNavigate={vi.fn()} onReset={vi.fn()} screen="home" shortcut="Control+Space" status="Ready" />
    <main><PrivacyTab /></main>
  </>);
}

beforeEach(() => {
  vi.clearAllMocks();
  label = 'main';
  status = available;
  respond = async () => status;
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(listen).mockResolvedValue(() => {});
  vi.mocked(invoke).mockImplementation(async name => {
    if (name === 'update_status') return status;
    if (name === 'update_action') return respond();
    return null;
  });
});

it('shares one native subscription, never starts a download and treats notes as opaque text', async () => {
  mount();
  await act(async () => {});
  expect(rail().queryByText('0.8.0 available')).toBeVisible();
  expect(within(screen.getByRole('main')).getByText('0.8.0 available')).toBeVisible();
  expect(vi.mocked(listen).mock.calls.filter(([name]) => name === event)).toHaveLength(1);
  expect(actions()).toEqual([]);
  expect(rail().queryByText(available.notes)).toBeNull();
  await click(button('What’s new'));
  expect(rail().getByText(available.notes)).toBeVisible();
  expect(document.querySelector('aside img')).toBeNull();
  await change({ ...available, version: '0.9.0', revision: 2 });
  expect(button('What’s new')).toHaveAttribute('aria-expanded', 'false');
  expect(rail().getByText('0.9.0 available')).toBeVisible();
  expect(actions()).toEqual([]);
  await click(button('Not now'));
  expect(actions()).toEqual([{ action: 'dismiss', version: '0.9.0' }]);
});

it.each(['browser', 'overlay'])('does not even subscribe in the %s', async environment => {
  vi.mocked(isTauri).mockReturnValue(environment !== 'browser');
  label = environment === 'overlay' ? 'overlay' : 'main';
  mount();
  await act(async () => {});
  expect(vi.mocked(listen).mock.calls.some(([name]) => name === event)).toBe(false);
  expect(vi.mocked(invoke).mock.calls.some(([name]) => name.startsWith('update_'))).toBe(false);
  expect(screen.queryByText('App updates')).toBeNull();
});

it('keeps disabled, idle and background results quiet; manual feedback belongs in Settings', async () => {
  status = null;
  mount();
  await act(async () => {});
  expect(screen.queryByText('App updates')).toBeNull();
  const idle = { ...available, phase: 'idle', version: null, notes: null } as const;
  await change(idle);
  const check = settings().getByRole('button', { name: 'Check for updates' });
  expect(check).toBeEnabled();
  for (const [phase, message] of [['checking', 'Checking for updates…'], ['current', 'Voxloom is up to date.'],
    ['checkFailed', 'Couldn’t check for updates.']] as const) {
    await change({ ...idle, phase });
    expect(screen.queryByText(message)).toBeNull();
    await change({ ...idle, phase, manual: true });
    expect(settings().getByText(message)).toBeVisible();
    expect(rail().queryByRole('group', { name: 'App updates' })).toBeNull();
    if (phase === 'checking') expect(check).toBeDisabled();
  }
  await click(check);
  expect(actions()).toEqual([{ action: 'check', version: null }]);
  await change(null);
  expect(screen.queryByText('App updates')).toBeNull();
});

it('can join a background check, then shows its manual result without a second action', async () => {
  const checking = { ...available, phase: 'checking', version: null, notes: null } as const;
  status = checking;
  mount();
  const check = await screen.findByRole('button', { name: 'Check for updates' });
  expect(check).toBeEnabled();
  respond = async () => ({ ...checking, manual: true, revision: 2 });
  await click(check);
  expect(check).toBeDisabled();
  expect(settings().getByText('Checking for updates…')).toBeVisible();
  await change({ ...status, manual: true, phase: 'checkFailed', revision: 3 });
  expect(settings().getByText('Couldn’t check for updates.')).toBeVisible();
  expect(actions()).toEqual([{ action: 'check', version: null }]);
});

it('reflects only saved automatic preferences and recovers from a rejected change without leaking IPC errors', async () => {
  mount();
  const toggle = await screen.findByRole('switch', { name: 'Check automatically' });
  expect(toggle).toBeChecked();
  expect(toggle).toHaveAccessibleDescription('Once a day, Voxloom checks voxloom.app. No dictations, analytics or device identifiers are sent.');
  respond = async () => { throw new Error('opaque failure'); };
  await click(toggle);
  expect(settings().getByText('Couldn’t save this change.')).toBeVisible();
  expect(toggle).toBeChecked();
  expect(screen.queryByText(/opaque failure/)).toBeNull();
  respond = async () => ({ ...available, revision: 2, automatic: false });
  await click(toggle);
  expect(toggle).not.toBeChecked();
  expect(settings().queryByText('Couldn’t save this change.')).toBeNull();
  await click(toggle);
  expect(actions()).toEqual(['disable', 'disable', 'enable'].map(action => ({ action, version: null })));
});

it('locks both surfaces during an action and never rolls back a newer invalidation', async () => {
  mount();
  await rail().findByText('0.8.0 available');
  let finish!: (value: UpdateView) => void;
  respond = () => new Promise(resolve => { finish = resolve; });
  await click(button('Update'));
  const other = settings().getByRole('button', { name: 'Update' });
  expect(other).toBeDisabled();
  await click(other);
  await change({ ...available, phase: 'ready', revision: 4 });
  await act(async () => finish({ ...available, phase: 'downloading', revision: 3 }));
  await change(available);
  expect(button('Restart now')).toBeEnabled();
  expect(actions()).toEqual([{ action: 'download', version: '0.8.0' }]);
});

it('does not resurrect an offer if native disables updates while an earlier read is in flight', async () => {
  let delayed!: (view: UpdateView) => void;
  const first = new Promise<UpdateView>(resolve => { delayed = resolve; });
  let reads = 0;
  vi.mocked(invoke).mockImplementation(async name => {
    if (name !== 'update_status') return null;
    return ++reads === 1 ? first : status;
  });
  mount();
  await act(async () => {});
  await change(null);
  await act(async () => delayed(available));
  expect(reads).toBe(2);
  expect(screen.queryByText('App updates')).toBeNull();
});

it('shows indeterminate and measured download progress, then waits for explicit retry on either failure', async () => {
  mount();
  for (const progress of [null, 0, 39, 100]) {
    await change({ ...available, phase: 'downloading', progress });
    const bar = rail().getByRole('progressbar', { name: 'Downloading…' });
    if (progress === null) expect(bar).not.toHaveAttribute('value');
    else expect(bar).toHaveAttribute('value', String(progress));
    expect(rail().queryByRole('button', { name: 'Update' })).toBeNull();
  }
  expect(actions()).toEqual([]);
  for (const [phase, message] of [['downloadFailed', 'Download failed.'], ['installFailed', 'Couldn’t install the update.']] as const) {
    await change({ ...available, phase });
    expect(rail().getByText(message)).toBeVisible();
    await click(button('Try again'));
  }
  expect(actions()).toEqual(Array(2).fill({ action: 'download', version: '0.8.0' }));
});

it('keeps Later available during dictation, then permits only an explicit restart in Settings', async () => {
  status = { ...available, phase: 'ready', busy: true };
  mount();
  await rail().findByText('0.8.0 ready');
  expect(button('Restart now')).toBeDisabled();
  expect(button('Restart now')).toHaveAccessibleDescription('Finish dictating before restarting.');
  await click(button('Restart now'));
  const later = { ...available, phase: 'later', revision: 2 } as const;
  respond = async () => later;
  await click(button('Restart later'));
  expect(rail().queryByText('0.8.0 ready')).toBeNull();
  expect(settings().getByText('Installs when you quit Voxloom.')).toBeVisible();
  for (const name of ['Update', 'Restart later']) expect(screen.queryByRole('button', { name })).toBeNull();
  respond = async () => ({ ...later, phase: 'installing', revision: 3 });
  await click(settings().getByRole('button', { name: 'Restart now' }));
  expect(rail().getByText('Installing update…')).toBeVisible();
  expect(actions()).toEqual(['later', 'restart'].map(action => ({ action, version: '0.8.0' })));
});

it('releases a late listener without reading after unmount', async () => {
  const unlisten = vi.fn();
  let finish!: () => void;
  vi.mocked(listen).mockImplementation(name => name === event
    ? new Promise(resolve => { finish = () => resolve(unlisten); }) : Promise.resolve(() => {}));
  const { unmount } = mount();
  unmount();
  await act(async () => finish());
  expect(unlisten).toHaveBeenCalledOnce();
  expect(vi.mocked(invoke).mock.calls.some(([name]) => name === 'update_status')).toBe(false);
});
