import { useEffect, type ReactNode } from 'react';

export interface ModalShellProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalShell({ title, subtitle, eyebrow, onClose, children }: ModalShellProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="hl-card animate-rise flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden shadow-lift">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-linen/60 px-6 py-4">
          <div className="min-w-0">
            {eyebrow ? <p className="hl-eyebrow text-copper">{eyebrow}</p> : null}
            <h2
              id="modal-title"
              className={`${eyebrow ? 'mt-1 ' : ''}text-lg font-bold tracking-tight text-ink`}
            >
              {title}
            </h2>
            {subtitle ? <p className="mt-1 text-xs text-ink-muted">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="shrink-0 rounded-lg p-1.5 text-ink-muted transition hover:bg-linen-deep hover:text-ink"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}
