import { formattingLocale, getLocale } from './locale';
import { t } from './index';
import { cardinalForms } from './cardinalForms';

export function number(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(formattingLocale(), options).format(value);
}
export function dateTime(value: number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(formattingLocale(), options).format(value);
}
export function count(value: number, one: string, other: string): string {
  const locale = getLocale();
  const category = new Intl.PluralRules(locale).select(value);
  const forms = cardinalForms.find(pair => pair.one === one && pair.other === other)?.locales[locale];
  return `${number(value)} ${forms?.[category] ?? t(category === 'one' ? one : other)}`;
}
export function percent(ratio: number): string {
  return number(ratio, { style: 'percent', maximumFractionDigits: 0 });
}
export function countMessage(value: number, one: string, other: string): string {
  return t(new Intl.PluralRules(getLocale()).select(value) === 'one' ? one : other, { count: number(value) });
}
export function secondsLabel(value: number): string {
  if (getLocale() === 'en') return `${number(value)}s`;
  return number(value, { style: 'unit', unit: 'second', unitDisplay: 'short' });
}

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (getLocale() === 'en') return s < 60 ? `${s}s` : m < 60 ? `${m}m ${s % 60}s` : `${h}h ${m % 60}m`;
  const unit = (value: number, unit: string) => number(value, { style: 'unit', unit, unitDisplay: 'short' }).replace(/[\u00a0\u202f]/g, ' ');
  return s < 60 ? unit(s, 'second') : m < 60 ? `${unit(m, 'minute')} ${unit(s % 60, 'second')}` : `${unit(h, 'hour')} ${unit(m % 60, 'minute')}`;
}
export function bytes(value: number): string {
  const gb = value >= 1_000_000_000;
  const amount = value / (gb ? 1_000_000_000 : 1_000_000);
  const size = number(amount, { minimumFractionDigits: gb ? 2 : 0, maximumFractionDigits: gb ? 2 : 0 });
  const unit = getLocale() === 'fr' ? (gb ? 'Go' : 'Mo') : (gb ? 'GB' : 'MB');
  return `${size} ${unit}`;
}
