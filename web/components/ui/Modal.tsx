'use client';

import * as React from 'react';

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
};

export function Modal({ open, onClose, title, children }: ModalProps) {
  if (!open) return null;

  return (
    <div className="sg-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="sg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sg-modal-header">
          <h2 id="modal-title" className="sg-card-title">
            {title ?? 'Dialog'}
          </h2>
          <button type="button" onClick={onClose} className="sg-btn-ghost" aria-label="Close">
            <span aria-hidden>✕</span>
          </button>
        </div>
        <div className="sg-modal-body">{children}</div>
      </div>
    </div>
  );
}

export default Modal;
