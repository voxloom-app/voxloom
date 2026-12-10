import type { UiLocale } from './locale';

// Bounded presentation leaves for the new catalogs. Keep shortcut controllers
// canonical and leave the previously shipped locales byte-for-byte unchanged.
const columns: Partial<Record<UiLocale, 0 | 1 | 2 | 3>> = { id: 0, hi: 1, bn: 2, 'pa-Guru': 3 };
const rtlColumns: Partial<Record<UiLocale, 0 | 1 | 2>> = { ar: 0, ur: 1, 'pa-Arab': 2 };
const rtlLeaves = {
  'Right Alt': ['Alt الأيمن', 'دایاں Alt', 'سجّی Alt'],
  'Right Super': ['Super الأيمن', 'دایاں Super', 'سجّی Super'],
  'the main Enter key': ['مفتاح Enter الرئيسي', 'مرکزی Enter کلید', 'مُکھ Enter کنجی'],
  'Finder search': ['البحث في Finder', 'Finder میں تلاش کرنے', 'Finder وچ لبّھن'],
  'Lock Screen': ['قفل الشاشة', 'اسکرین لاک کرنے', 'سکرین لاک کرن'],
  'the Character Viewer': ['عارض الأحرف', 'کریکٹر ویوئر', 'اکھر ویکھن والے'],
  'switching input sources': ['تبديل مصادر الإدخال', 'ان پٹ ذرائع بدلنے', 'ان پٹ ذریعے بدلن'],
  'hiding apps': ['إخفاء التطبيقات', 'ایپس چھپانے', 'ایپاں لُکاؤن'],
  'minimizing windows': ['تصغير النوافذ', 'ونڈوز چھوٹی کرنے', 'ونڈواں نِکیاں کرن'],
  'quitting apps': ['إنهاء التطبيقات', 'ایپس بند کرنے', 'ایپاں بند کرن'],
  'the app switcher': ['مبدّل التطبيقات', 'ایپ سوئچر', 'ایپ بدلن والے'],
  'closing windows': ['إغلاق النوافذ', 'ونڈوز بند کرنے', 'ونڈواں بند کرن'],
  'screenshots': ['لقطات الشاشة', 'اسکرین شاٹس لینے', 'سکرین دیاں تصویراں لَین'],
} as const;
const reservedFeatures = {
  'Finder search': ['pencarian Finder', 'Finder में खोज करने', 'Finder-এ অনুসন্ধানের', 'Finder ਵਿੱਚ ਖੋਜ'],
  'Lock Screen': ['mengunci layar', 'स्क्रीन लॉक करने', 'স্ক্রিন লক করার', 'ਸਕ੍ਰੀਨ ਲੌਕ ਕਰਨ'],
  'the Character Viewer': ['Penampil Karakter', 'कैरेक्टर व्यूअर', 'অক্ষর প্রদর্শকের', 'ਅੱਖਰ ਦਰਸ਼ਕ'],
  'switching input sources': ['beralih sumber input', 'इनपुट स्रोत बदलने', 'ইনপুট উৎস বদলানোর', 'ਇਨਪੁੱਟ ਸਰੋਤ ਬਦਲਣ'],
  'hiding apps': ['menyembunyikan aplikasi', 'ऐप छिपाने', 'অ্যাপ লুকানোর', 'ਐਪਾਂ ਲੁਕਾਉਣ'],
  'minimizing windows': ['meminimalkan jendela', 'विंडो छोटी करने', 'উইন্ডো ছোট করার', 'ਵਿੰਡੋਆਂ ਛੋਟੀਆਂ ਕਰਨ'],
  'quitting apps': ['menutup aplikasi', 'ऐप बंद करने', 'অ্যাপ বন্ধ করার', 'ਐਪਾਂ ਬੰਦ ਕਰਨ'],
  'the app switcher': ['pengalih aplikasi', 'ऐप बदलने', 'অ্যাপ পরিবর্তকের', 'ਐਪ ਬਦਲਣ'],
  'closing windows': ['menutup jendela', 'विंडो बंद करने', 'উইন্ডো বন্ধ করার', 'ਵਿੰਡੋਆਂ ਬੰਦ ਕਰਨ'],
  'screenshots': ['tangkapan layar', 'स्क्रीनशॉट लेने', 'স্ক্রিনশটের', 'ਸਕ੍ਰੀਨਸ਼ਾਟ ਲੈਣ'],
} as const;

const rightKeys = {
  'Right Alt': ['Alt kanan', 'दायाँ Alt', 'ডান Alt', 'ਸੱਜੀ Alt'],
  'Right Super': ['Super kanan', 'दायाँ Super', 'ডান Super', 'ਸੱਜੀ Super'],
} as const;

/** Call only for proven shortcut labels, never arbitrary diagnostic prose. */
export function shortcutKeyLabel(source: string, locale: UiLocale): string | undefined {
  const rtlColumn = rtlColumns[locale];
  if (rtlColumn !== undefined) {
    for (const [label, cap] of [['Right Alt', 'Alt'], ['Right Super', 'Super']] as const) {
      if (source === label) return rtlLeaves[label][rtlColumn];
      if (source === `${label} (${cap})`) return `${rtlLeaves[label][rtlColumn]} (${cap})`;
    }
    return undefined;
  }
  const column = columns[locale];
  if (column === undefined) return undefined;
  for (const [label, cap] of [['Right Alt', 'Alt'], ['Right Super', 'Super']] as const) {
    if (source === label) return rightKeys[label][column];
    if (source === `${label} (${cap})`) return `${rightKeys[label][column]} (${cap})`;
  }
  return undefined;
}

const mainEnter = ['tombol Enter utama', 'मुख्य कीबोर्ड की एंटर कुंजी', 'মূল কীবোর্ডের এন্টার কী', 'ਮੁੱਖ ਕੀਬੋਰਡ ਦੀ Enter ਕੁੰਜੀ'] as const;
// These frames use shortcutName (spoken label plus its physical cap), unlike
// comboLabel frames or displayKey's potentially unknown KeyboardEvent.key.
const namedKeyFrames = new Set([
  'Saved. On the next step, hold {keys} to try it.',
  'Saved. On the next step, hold {keys} to try it. Right {key} is also used for typing, so it may start dictation by accident.',
  'Another app already uses {keys}, so we kept your current shortcut, {kept}. Try different keys.',
  '{keys} didn’t work, and no shortcut is set right now. Try different keys{default}.',
  '{keys} needs Accessibility, and no shortcut is set right now. Allow Voxloom in System Settings › Privacy & Security › Accessibility, then choose Change shortcut and press the key again. Relaunch Voxloom if that doesn’t help.',
  '{keys} only works on its own on macOS, and no shortcut is set right now. Try different keys, or go back to the default.',
]);

/** Special descriptions are interpreted only in their producer's exact slot. */
export function shortcutKeySlot(source: string, locale: UiLocale, frame: string, slot: string,
  translate: (source: string, values: Record<string, string>) => string): string | undefined {
  const column = columns[locale];
  const rtlColumn = rtlColumns[locale];
  if (column === undefined && rtlColumn === undefined) return undefined;
  if ((slot === 'keys' || slot === 'kept') && namedKeyFrames.has(frame)) return shortcutKeyLabel(source, locale);
  if (slot !== 'key') return undefined;
  if (frame === 'Keypad Enter can\'t be used. Use {key} instead.' && source === 'the main Enter key') {
    return rtlColumn === undefined ? mainEnter[column!] : rtlLeaves['the main Enter key'][rtlColumn];
  }
  if (frame === '{key} can\'t be used. Use a letter, number, {named} or Tab.') {
    const keypad = /^Keypad ([0-9]|Add|Subtract|Multiply|Divide|Decimal|Equal|Comma)$/.exec(source);
    if (keypad) return translate('Keypad {key}', { key: keypad[1] });
  }
  return undefined;
}

/** Only the feature slot of the reserved-shortcut frame may call this. */
export function shortcutFeature(source: string, locale: UiLocale): string {
  const rtlColumn = rtlColumns[locale];
  if (rtlColumn !== undefined && Object.hasOwn(reservedFeatures, source)) return rtlLeaves[source as keyof typeof reservedFeatures][rtlColumn];
  // Spotlight keeps its product spelling; only Bengali's proven reserved
  // feature frame needs this genitive leaf. Never rewrite opaque slot data.
  if (locale === 'bn' && source === 'Spotlight') return 'Spotlight-এর';
  const column = columns[locale];
  return column !== undefined && Object.hasOwn(reservedFeatures, source)
    ? reservedFeatures[source as keyof typeof reservedFeatures][column] : source;
}
