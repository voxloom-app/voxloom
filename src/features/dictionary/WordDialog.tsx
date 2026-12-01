import { type FormEvent, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { validateWord } from '../../domain/dictionary';

type Props = {
  editing?: string;
  words: string[];
  fallbackOpener?: () => HTMLElement | null;
  opener: HTMLElement | null;
  onClose: () => void;
  onSave: (word: string, editing?: string) => void;
};

/** Add/Edit sheet (D5) with inline validation error (D6). One field: the word. Validation is unchanged. */
export function WordDialog({ editing, fallbackOpener, words, opener, onClose, onSave }: Props) {
  const [value, setValue] = useState(editing ?? '');
  const [error, setError] = useState('');
  const title = editing ? 'Edit dictionary word' : 'Add dictionary word';

  function save(event: FormEvent) {
    event.preventDefault();
    const result = validateWord(value, words, editing);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSave(result.word, editing);
  }

  return (
    <Dialog fallbackOpener={fallbackOpener} initialFocus="#dictionary-word" label={title} onClose={onClose} opener={opener}>
      <h2>{title}</h2>
      <form className="editor-form dictionary-word-form" onSubmit={save}>
        <div className="field">
          <label htmlFor="dictionary-word">Word</label>
          <input
            aria-describedby={error ? 'dictionary-word-error' : 'dictionary-word-hint'}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            id="dictionary-word"
            onChange={(event) => setValue(event.target.value)}
            value={value}
          />
          {error
            ? <p className="form-error" id="dictionary-word-error" role="alert">{error}</p>
            : <p className="field__hint" id="dictionary-word-hint">A word or name, spelled exactly as you want it written.</p>}
        </div>
        <div className="editor-actions">
          <button className="btn" onClick={onClose} type="button">Cancel</button>
          <button className="btn primary" type="submit">Save</button>
        </div>
      </form>
    </Dialog>
  );
}
