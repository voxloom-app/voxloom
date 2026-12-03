import type { ReactNode } from 'react';
import { uiError, useT } from '../i18n';
import { Icon } from './Icon';

export type BannerTone = 'info' | 'warn' | 'error' | 'ok';

type Props = { tone?: BannerTone; children: ReactNode; action?: ReactNode };

/** Inline notice. Errors are announced (role="alert"); others are status. */
export function Banner({ tone = 'info', children, action }: Props) {
  const t = useT();
  return (
    <div className={`banner banner--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={tone === 'ok' ? 'check' : tone === 'info' ? 'info' : 'warn'} size={14} />
      <span className="banner__text">{typeof children === 'string' ? (tone === 'error' ? uiError(children) : t(children)) : children}</span>
      {action}
    </div>
  );
}
