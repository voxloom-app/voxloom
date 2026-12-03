import { t, useT } from '../i18n';
import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { focusableSelector as selector, trapTab } from './focusTrap';
import { Icon } from './Icon';
import { beginModal } from '../app/modalState';

interface DialogProps {
  children: ReactNode;
  /** CSS selector for the element focused on open; defaults to the first focusable. */
  initialFocus?: string;
  label: string;
  onClose: () => void;
  /** Override only the Escape action (e.g. cancel dictation but retain the note). */
  onEscape?: () => void;
  opener?: HTMLElement | null;
  /** Resolved on close, after React has replaced any removed opener. */
  fallbackOpener?: string | (() => HTMLElement | null);
}

export function Dialog({ children, fallbackOpener, initialFocus, label, onClose, onEscape, opener }: DialogProps) {
  useT();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => beginModal(), []);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('#root');
    const wasHidden = root?.getAttribute('aria-hidden');
    const wasInert = root?.inert ?? false;
    if (root) {
      root.inert = true;
      root.setAttribute('aria-hidden', 'true');
    }
    const panelEl = panel.current;
    (panelEl?.querySelector<HTMLElement>(initialFocus ?? selector)
      ?? panelEl?.querySelector<HTMLElement>(selector))?.focus();
    return () => {
      if (root) {
        root.inert = wasInert;
        if (wasHidden === null) root.removeAttribute('aria-hidden');
        else root.setAttribute('aria-hidden', wasHidden ?? 'true');
      }
      if (opener?.isConnected) opener.focus();
      else if (fallbackOpener) {
        const fallback = typeof fallbackOpener === 'function'
          ? fallbackOpener()
          : document.querySelector<HTMLElement>(fallbackOpener);
        if (fallback?.isConnected) fallback.focus();
      }
    };
  }, [fallbackOpener, initialFocus, opener]);

  useEffect(() => {
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      (onEscape ?? onClose)();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose, onEscape]);

  return createPortal(
    <div
      aria-label={label}
      aria-modal="true"
      className="overlay"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
      onKeyDown={(event) => trapTab(event, panel.current)}
      role="dialog"
    >
      {/* The sheet hangs from the window's top edge on two threads: a lit rod on top,
          the cloth unrolling from it, and the warp left loose as a fringe (ui-iter-19). */}
      <div className="overlay__hang" onMouseDown={(event) => event.stopPropagation()}>
        <span aria-hidden="true" className="overlay__rod" />
        <div className="overlay__cloth">
          <div className="overlay__panel" ref={panel}>
            <button
              aria-label={t('Close {p0}', { p0: label })}
              className="xbtn modal-close"
              onClick={onClose}
              type="button"
            >
              <Icon name="x" size={12} />
            </button>
            {children}
          </div>
        </div>
        <span aria-hidden="true" className="overlay__fringe" />
      </div>
    </div>,
    document.body,
  );
}
