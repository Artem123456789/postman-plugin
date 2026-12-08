import { Dialog } from './Dialog';

interface ConfirmDialogProps {
  title: string;
  message: string;
  okText: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, okText, danger, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <Dialog title={title} okText={okText} danger={danger} onOk={onConfirm} onCancel={onCancel}>
      <p className="dialog-message">{message}</p>
    </Dialog>
  );
}
