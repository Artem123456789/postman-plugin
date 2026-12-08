import { useState } from 'react';
import { HTTP_METHODS } from '../../bridge/types';
import { methodClass } from '../method';
import { Dialog } from './Dialog';

export interface NewRequestInput {
  name: string;
  method: string;
  url: string;
}

export function NewRequestDialog({ onSubmit, onCancel }: { onSubmit: (input: NewRequestInput) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [method, setMethod] = useState<string>('GET');
  const [url, setUrl] = useState('');

  return (
    <Dialog
      title="New Request"
      okText="Create"
      okDisabled={name.trim().length === 0}
      onOk={() => onSubmit({ name: name.trim(), method, url: url.trim() })}
      onCancel={onCancel}
    >
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} spellCheck={false} />
      </label>
      <div className="field">
        <span>Method and URL</span>
        <div className="url-group">
          <select aria-label="Method" className={`method-select ${methodClass(method)}`} value={method}
            onChange={(e) => setMethod(e.target.value)}>
            {HTTP_METHODS.map((m) => <option key={m} className={methodClass(m)}>{m}</option>)}
          </select>
          <input aria-label="URL" className="url-input" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://api.example.com/resource" spellCheck={false} />
        </div>
      </div>
    </Dialog>
  );
}
