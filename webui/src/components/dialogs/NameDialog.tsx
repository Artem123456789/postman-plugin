import { useState } from 'react';
import { Dialog } from './Dialog';

interface NameDialogProps {
  title: string;
  initialName?: string;
  okText?: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

/** Asks for the name of a new or renamed workspace, collection, folder or request. */
export function NameDialog({ title, initialName = '', okText, onSubmit, onCancel }: NameDialogProps) {
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();

  return (
    <Dialog title={title} okText={okText} okDisabled={trimmed.length === 0} onOk={() => onSubmit(trimmed)} onCancel={onCancel}>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} spellCheck={false} />
      </label>
    </Dialog>
  );
}
