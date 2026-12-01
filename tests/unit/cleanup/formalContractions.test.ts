import { describe, expect, it, vi } from 'vitest';
import { formalPass } from '../../../src/services/cleanup/formalPass';
import { runCleanup } from '../../../src/services/cleanup/runCleanup';
import type { CleanupRequest } from '../../../src/services/cleanup/types';

const cases = [
  // A participle is not automatically `has`: passive/adjectival readings exist.
  ['He\'s eaten lunch.', 'He\'s eaten lunch.'],
  ['She\'s lost her keys.', 'She\'s lost her keys.'],
  ['It’s taken three hours.', 'It’s taken three hours.'],
  ['He has eaten lunch.', 'He has eaten lunch.'],
  ['She has lost her keys.', 'She has lost her keys.'],
  ['It is taken with food.', 'It is taken with food.'],
  ['She is lost in thought.', 'She is lost in thought.'],
  ['It\'s eaten with a spoon.', 'It\'s eaten with a spoon.'],
  ['He\'s finished.', 'He\'s finished.'],
  ['She\'s gone.', 'She\'s gone.'],
  ['He\'s already eaten lunch.', 'He\'s already eaten lunch.'],
  ['She\'s not lost her keys.', 'She\'s not lost her keys.'],
  ['He\'s a doctor.', 'He is a doctor.'],
  ['That\'s so cool.', 'That is so cool.'],
  ['There\'s been a delay.', 'There has been a delay.'],
  ['It\'s, um, been fine.', 'It has been fine.'],
  ['She\'s got the keys.', 'She has got the keys.'],
  ['Rowan\'s laptop is fine.', 'Rowan\'s laptop is fine.'],
  ['Everyone\'s laptop is fine.', 'Everyone\'s laptop is fine.'],
  ['He\'s. Been there.', 'He\'s. Been there.'],
  ['It\'s `been` fine.', 'It\'s `been` fine.'],
  ['He said "he’s eaten lunch".', 'He said "he’s eaten lunch".'],
] as const;

describe('Formal contraction meaning preservation', () => {
  it.each(cases)('conservatively normalizes %s', (raw, expected) => {
    expect(formalPass(raw)).toBe(expected);
    expect(formalPass(expected)).toBe(expected);
  });

  it.each(cases)('does not prompt or deliver deterministic corruption: %s', async (rawText, expected) => {
    let prompted = '';
    const engine = {
      cancel: vi.fn(),
      run: vi.fn(async (request: CleanupRequest) => {
        const transcript: string = JSON.parse(request.prompt.split('\n').at(-1)!).transcript;
        prompted = transcript;
        return transcript;
      }),
    };
    await expect(runCleanup({
      engine, rawText, requestId: 'contraction',
      signal: { aborted: false, onAbort: vi.fn() },
      snapshot: { dictionary: [], enabled: true, modelId: 'qwen3-0.6b-q4-k-m', style: 'formal' },
    })).resolves.toEqual({ finalText: expected, status: 'cleaned' });
    expect(engine.run).toHaveBeenCalledOnce();
    expect(prompted).toBe(expected);
  });
});

describe('Formal guard reads a host\'s \'s and its expansion as the same', () => {
  const run = (rawText: string, output: string) => runCleanup({
    engine: { cancel: vi.fn(), run: vi.fn(async () => output) }, rawText, requestId: 'expanded',
    signal: { aborted: false, onAbort: vi.fn() },
    snapshot: { dictionary: [], enabled: true, modelId: 'qwen3-0.6b-q4-k-m', style: 'formal' },
  });

  it.each([
    ['um so it\'s important to ship today, you know', 'It is important to ship today.'],
    ['it\'s important to ship today', 'It is important to ship today.'],
    ['that\'s what we need', 'That is what we need.'],
    ['he\'s working on it', 'He is working on it.'],
    ['she’s eaten lunch', 'She has eaten lunch.'],
    ['everything\'s broken right now', 'Everything is broken right now.'],
    ['it is important to ship today', 'It\'s important to ship today.'],
  ])('accepts a model that expands or keeps it: %s → %s', async (rawText, finalText) => {
    await expect(run(rawText, finalText)).resolves.toEqual({ finalText, status: 'cleaned' });
  });

  it.each([
    ['so John\'s car is in the shop', 'John\'s car is in the shop.'],
    ['so Everyone\'s laptop is fine', 'Everyone\'s laptop is fine.'],
  ])('leaves a possessive alone: %s', async (rawText, finalText) => {
    await expect(run(rawText, finalText)).resolves.toEqual({ finalText, status: 'cleaned' });
  });

  it('still rejects a changed pronoun behind the expansion', async () => {
    await expect(run('it\'s important to ship today', 'She is important to ship today.'))
      .resolves.toMatchObject({ status: 'fallback', reason: 'invalid-output' });
  });
});
