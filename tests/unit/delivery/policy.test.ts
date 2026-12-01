// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  mayInsert,
  planDelivery,
  shouldRestoreClipboard,
  unavailableSnapshot,
} from '../../../src/services/delivery/policy';
import type { TargetSnapshot } from '../../../src/services/delivery/types';

function snap(partial: Partial<TargetSnapshot>): TargetSnapshot {
  return {
    appName: 'Notes',
    appPid: 100,
    capturedAt: 1,
    elementId: '100:AXTextArea:',
    elementRole: 'AXTextArea',
    insertable: true,
    kind: 'insertable',
    reason: null,
    ...partial,
  };
}

describe('mayInsert / planDelivery', () => {
  it('plans insert only for insertable targets', () => {
    expect(mayInsert(snap({}))).toBe(true);
    expect(planDelivery(snap({}))).toEqual({
      action: 'insert',
      target: snap({}),
    });
  });

  it('fails a secure field: no paste and no Copy', () => {
    const secure = snap({
      insertable: false,
      kind: 'secure',
      reason: 'secure field — insert skipped',
    });
    expect(planDelivery(secure)).toEqual({
      action: 'fail',
      kind: 'secure',
      reason: 'Password field: not pasted or copied',
    });
    expect(planDelivery({ ...secure, knownTerminal: true }).action).toBe('fail');
  });

  it('never shared-pastes into a secure field, even with a matching token', () => {
    const secure = snap({
      insertable: false,
      kind: 'secure',
      reason: 'secure field — insert skipped',
      sharedPasteToken: 'completion-token',
    });
    expect(planDelivery(secure, secure).action).toBe('fail');
  });

  it('plans shared paste for any pasteable kind with a matching token', () => {
    for (const kind of ['insertable', 'unsupported', 'unavailable'] as const) {
      const t = snap({ insertable: kind === 'insertable', kind, sharedPasteToken: 'completion-token' });
      expect(planDelivery(t, t)).toEqual({ action: 'shared-paste', target: t });
    }
  });

  it('plans Copy for closed / changed / unsupported', () => {
    for (const kind of ['closed', 'changed', 'unsupported'] as const) {
      const t = snap({ insertable: false, kind, reason: `${kind} reason` });
      const plan = planDelivery(t);
      expect(plan.action).toBe('copy');
    }
  });
});

describe('shouldRestoreClipboard', () => {
  it('restores only when snapshot ok, write completed, no intervening copy', () => {
    expect(shouldRestoreClipboard({
      currentAfterOurWrite: 'ours',
      ourText: 'ours',
      ourWriteCompleted: true,
      priorText: 'prior',
      snapshotOk: true,
    })).toEqual({ restore: true, skipReason: null });
  });

  it('skips when no snapshot', () => {
    expect(shouldRestoreClipboard({
      currentAfterOurWrite: 'ours',
      ourText: 'ours',
      ourWriteCompleted: true,
      priorText: null,
      snapshotOk: false,
    }).restore).toBe(false);
  });

  it('skips when clipboard changed (user intervening copy)', () => {
    const r = shouldRestoreClipboard({
      currentAfterOurWrite: 'user-copied',
      ourText: 'ours',
      ourWriteCompleted: true,
      priorText: 'prior',
      snapshotOk: true,
    });
    expect(r.restore).toBe(false);
    expect(r.skipReason).toMatch(/changed/);
  });
});

describe('unavailableSnapshot', () => {
  it('marks non-insertable unavailable', () => {
    const u = unavailableSnapshot(42, 'no snap');
    expect(u.insertable).toBe(false);
    expect(u.kind).toBe('unavailable');
    expect(u.capturedAt).toBe(42);
  });
});
