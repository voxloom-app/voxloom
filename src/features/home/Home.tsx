import { t, useT } from '../../i18n';
import { useState } from 'react';
import { useApp } from '../../app/AppContext';
import { Icon } from '../../components/Icon';
import { isTauriEnv } from '../../services/capture/captureService';
import type { CleanupModelStore } from '../../services/cleanup/contracts';
import type { UseDogfoodCaptureResult } from '../../services/stt/useDogfoodCapture';
import { wovenRecords } from './pickWords';
import { DictationReader } from './DictationReader';
import { EarlierDictations } from './EarlierDictations';
import { HomeColophon } from './HomeColophon';
import { HomeHero } from './HomeHero';
import { stagePhase } from './stagePhase';

interface HomeProps {
  /** Shared App-level dogfood capture (also driven by global gesture). */
  dogfood: UseDogfoodCaptureResult;
  /** Test seam: cleanup model status for the hero caption. */
  cleanupModelStore?: CleanupModelStore;
  onToast: (message: string) => void;
}

export function Home({ cleanupModelStore, dogfood, onToast }: HomeProps) {
  useT();
  const { clipboard, state } = useApp();
  const isNative = isTauriEnv();
  const phase = stagePhase(dogfood.phase, dogfood.captureState.kind === 'active', state.dictation);
  const woven = wovenRecords(state.records);
  const recent = woven.slice(0, 6);
  const last = recent[0] ?? null;
  // Freeze only the page IDs. A new dictation doesn't displace the oldest page
  // mid-read; deletion or retention changes always withdraw the actual words.
  const [reader, setReader] = useState<{ id: string; ids: string[]; opener: HTMLButtonElement } | null>(null);
  const read = (id: string, opener: HTMLButtonElement) => setReader({ id, ids: recent.map((r) => r.id), opener });
  const pages = reader ? woven.filter((r) => reader.ids.includes(r.id)) : [];
  const page = pages.findIndex((r) => r.id === reader?.id);
  if (reader && page < 0) setReader(null);
  // A failed or unretained current run owns recovery, not an older record
  // that happens to contain the same words.
  const transcript = dogfood.transcript;
  const recovery = transcript?.text.trim() && transcript.recordId !== last?.id ? transcript.text : null;
  const staged = recovery ? null : last;
  // The newest dictation when Home opened; anything newer weaves in on the stage.
  const [openedOn] = useState(() => last?.id ?? null);

  async function copy(text: string) {
    try {
      await clipboard.copy(text);
      onToast('Copied to clipboard');
    } catch {
      onToast('Copy failed');
    }
  }

  return (
    <div className="home">
      {/* The voice stage: one dark instrument in both themes, alive while you dictate.
          Dictating from the window starts on its weft, beside Copy (ui-iter-21). The mic
          readout is gone (ui-iter-25): the Start capsule and the rail already say it. */}
      <div className="stage" data-phase={phase}>
        <HomeHero
          capture={{ dogfood, isNative, onCopy: (t) => { void copy(t); } }}
          pick={staged && { fresh: staged.id !== openedOn, onCopy: (t) => { void copy(t); }, onRead: read, record: staged }}
        />
        {recovery && (
          <section aria-labelledby="recovery-title" aria-live="polite" className="dogfood-transcript stage__recovery">
            <div>
              <h2 className="dogfood-transcript__label" id="recovery-title">{t('Last transcript')}</h2>
              <p>{recovery}</p>
              <p className="fine">{t('Available for manual recovery even when History retention is Off.')}</p>
            </div>
            <button className="btn" onClick={() => { void copy(recovery); }} type="button">
              <Icon name="copy" />{t(' Copy last transcript')}</button>
          </section>
        )}
      </div>
      {/* The open page (ui-iter-29): what the loom wove before the last pick hangs straight
          under the weft, on the same surface, with no sheet between your words. How they are
          made closes the page as its colophon. Every page lies open since ui-iter-31 (frame.css). */}
      <div className="home-page">
        <EarlierDictations earlier={recovery ? recent.slice(0, 5) : recent.slice(1)} hasWords={last !== null || Boolean(recovery)} onCopy={(t) => { void copy(t); }} onRead={read} />
        <HomeColophon cleanupModelStore={cleanupModelStore} isNative={isNative} />
      </div>
      {reader && page >= 0 && (
        <DictationReader count={pages.length} index={page} onClose={() => setReader(null)}
          onTurn={(index) => setReader({ ...reader, id: pages[index].id })} opener={reader.opener} record={pages[page]} />
      )}
    </div>
  );
}
