import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';

interface DialogProps {
  title: string;
  children: ReactNode;
  okText?: string;
  danger?: boolean;
  okDisabled?: boolean;
  onOk: () => void;
  onCancel: () => void;
}

/** A modal dialog: Enter submits, Escape or clicking outside cancels. */
export function Dialog({ title, children, okText = 'OK', danger, okDisabled, onOk, onCancel }: DialogProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    // Focus the first field once, or the OK button when there is none.
    const target = formRef.current?.querySelector<HTMLElement>('input, select, textarea') ??
      formRef.current?.querySelector<HTMLElement>('button[type=submit]');
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!okDisabled) onOk();
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form ref={formRef} className="dialog" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit}>
        <div className="dialog-title">{title}</div>
        <div className="dialog-body">{children}</div>
        <div className="dialog-buttons">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button type="submit" className={danger ? 'danger' : 'primary'} disabled={okDisabled}>{okText}</button>
        </div>
      </form>
    </div>
  );
}
