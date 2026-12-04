import { afterEach, describe, expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';
import { ja } from '../../src/i18n/locales/ja';
import { zhHans } from '../../src/i18n/locales/zh-Hans';
import { resultText, spokenResultText } from '../../src/overlay/OverlayWaveformView';

const japaneseLocalCopy = {
  'Speak in any app. Release to type. Transcribed locally with Whisper.': 'どのアプリでも話し、キーを離すと文字になります。Whisperがローカルで文字起こしします。',
  'Cleaned up locally': 'ローカルで文章を整えました',
  'Audio is captured locally and not stored. No audio or transcript is sent to a remote service. Models download only when you ask. The global shortcut registers, or reverts to the last working one if there’s a conflict (register-or-revert).': '音声はローカルで録音され、保存されません。音声も文字起こしも外部サービスには送信されません。モデルは操作したときだけダウンロードします。グローバルショートカットは登録を試み、競合があれば最後に使えた設定に戻します (register-or-revert)。',
  'Local Whisper and Parakeet models. Nothing downloads until you click Download, not when the app opens or Settings is shown.': 'ローカルで動くWhisperとParakeetのモデルです。「ダウンロード」をクリックするまで、何もダウンロードしません。アプリの起動や設定の表示だけでは開始されません。',
  'Clean up transcripts locally': 'ローカルで文字起こしを整える',
  'The selected speech model runs locally. The download needs internet; speech is not sent to a cloud model. Text cleanup stays off during practice.': '選択した音声認識モデルは、ローカルで動きます。ダウンロードにはインターネットが必要ですが、音声はクラウドモデルに送信されません。練習中は文章の整形がオフになります。',
} satisfies Partial<typeof ja>;

const simplifiedHandsFreeCopy = {
  'Hands-free': '免按住',
  'Now, go hands-free.': '现在试试免按住。',
  'Hands-free keeps listening after you let go, for longer thoughts.': '免按住模式在松开按键后仍会继续聆听，适合较长表达。',
  'to go hands-free. Press once more to finish.': '即可免按住说话，再按一次结束。',
  'Opens after one hands-free try': '完成一次免按住练习后可用',
  'Listening hands-free · press once to finish': '免按住聆听中 · 按一次结束',
  'Click, then press keys. Hold to dictate; double-tap to latch.': '点击后按下所需按键。按住即可听写，连按两次开启免按住模式。',
} satisfies Partial<typeof zhHans>;

afterEach(() => setLanguage('en'));

describe('bounded CJK review copy corrections', () => {
  it('keeps compact Japanese HUD uncertainty distinct from confirmed copy and preserves English sources', () => {
    const source = 'Maybe inserted · copied';
    const spoken = 'May have been inserted; also copied. If it\'s missing, press {paste} to paste.';
    setLanguage('ja');
    expect(ja[source]).toBe('挿入未確認 · コピー済み');
    expect(t(source)).toBe('挿入未確認 · コピー済み');
    expect(resultText('maybe-copied', true)).toBe('挿入未確認 · コピー済み');
    expect(spokenResultText('maybe-copied', true)).toBe(t(spoken, { paste: 'Command V' }));
    setLanguage('en');
    expect(t(source)).toBe(source);
    expect(resultText('maybe-copied', true)).toBe(source);
    expect(spokenResultText('maybe-copied', true)).toBe(spoken.replace('{paste}', 'Command V'));
  });

  it.each(Object.entries(japaneseLocalCopy))('keeps platform-neutral Japanese copy for %s', (key, expected) => {
    expect(ja[key as keyof typeof ja]).toBe(expected);
    setLanguage('ja');
    expect(t(key)).toBe(expected);
    setLanguage('en');
    expect(t(key)).toBe(key);
  });

  it.each(Object.entries(simplifiedHandsFreeCopy))('describes no holding, not no keys, for %s', (key, expected) => {
    expect(zhHans[key as keyof typeof zhHans]).toBe(expected);
    setLanguage('zh-Hans');
    expect(t(key)).toBe(expected);
    setLanguage('en');
    expect(t(key)).toBe(key);
  });

  it('preserves actual platform instructions, brands, practice samples and quoted button names', () => {
    expect(ja['On this Mac']).toBe('このMac上');
    expect(ja['This model is unavailable on this Mac.']).toBe('このMacではこのモデルを利用できません。');
    expect(ja['If macOS asks you to quit and reopen Voxloom, resume setup after reopening.']).toBe('macOSからVoxloomの終了と再起動を求められたら、再起動後に設定を再開してください。');
    expect(ja['Not needed on Windows.']).toBe('Windowsでは不要です。');
    expect(japaneseLocalCopy['Local Whisper and Parakeet models. Nothing downloads until you click Download, not when the app opens or Settings is shown.']).toContain(`「${ja.Download}」`);
    for (const catalog of [ja, zhHans]) {
      expect(catalog['Command V']).toBe('Command V');
      expect(catalog['Control V']).toBe('Control V');
      expect(catalog['Try: My first words with Voxloom.']).toContain('My first words with Voxloom.');
      expect(catalog['Try: Now I can speak hands-free.']).toContain('Now I can speak hands-free.');
      expect(catalog['Your words are in the note. Choose Try double-tap for the second way.']).toContain(catalog['Try double-tap →'].replace(' →', ''));
      expect(catalog['Qwen3 0.6B is installed.']).toContain('Qwen3 0.6B');
    }
  });
});
