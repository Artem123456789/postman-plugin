import type { ReactNode } from 'react';

/** Small 16px line icons in the spirit of the IntelliJ icon set; they inherit `currentColor`. */
function Icon({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <svg className="icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export const RefreshIcon = () => (
  <Icon><path d="M13 8a5 5 0 1 1-1.6-3.7" /><path d="M13 2.5v3h-3" /></Icon>
);

export const AddIcon = () => (
  <Icon><path d="M8 3v10M3 8h10" /></Icon>
);

export const EditIcon = () => (
  <Icon><path d="M10.5 2.5l3 3L6 13H3v-3z" /></Icon>
);

export const DeleteIcon = () => (
  <Icon><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" /></Icon>
);

export const LogoutIcon = () => (
  <Icon><path d="M6 13H3V3h3M10 5l3 3-3 3M13 8H6.5" /></Icon>
);

export const ChevronIcon = ({ open }: { open: boolean }) => (
  <Icon><path d={open ? 'M4.5 6.5L8 10l3.5-3.5' : 'M6.5 4.5L10 8l-3.5 3.5'} /></Icon>
);

export const BackIcon = () => (
  <Icon><path d="M9.5 4.5L6 8l3.5 3.5" /></Icon>
);

export const WorkspaceIcon = () => (
  <Icon><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M2 6h12" /></Icon>
);

export const CollectionIcon = () => (
  <Icon><path d="M3 3.5h7l3 3v6H3z" /><path d="M5.5 8h5M5.5 10.5h3.5" /></Icon>
);

export const FolderIcon = () => (
  <Icon><path d="M2 4.5V12.5h12V6H7.5L6 4.5z" /></Icon>
);

export const ErrorIcon = () => (
  <Icon><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.5M8 10.8v.2" /></Icon>
);

export const MoreIcon = () => (
  <Icon><circle cx="3.5" cy="8" r="0.6" /><circle cx="8" cy="8" r="0.6" /><circle cx="12.5" cy="8" r="0.6" /></Icon>
);

export const CloseIcon = () => (
  <Icon><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></Icon>
);

export const EnvironmentIcon = () => (
  <Icon><rect x="2.5" y="2.5" width="11" height="11" rx="2" /><path d="M5.5 6h5M5.5 8h3M5.5 10h4" /></Icon>
);

export const CheckIcon = () => (
  <Icon><path d="M3.5 8.5l3 3 6-7" /></Icon>
);

/** A closed lock: a secret value. */
export const LockIcon = () => (
  <Icon><rect x="3.5" y="7" width="9" height="6.5" rx="1" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></Icon>
);

/** An open lock: a plain value that can be made secret. */
export const UnlockIcon = () => (
  <Icon><rect x="3.5" y="7" width="9" height="6.5" rx="1" /><path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1" /></Icon>
);
