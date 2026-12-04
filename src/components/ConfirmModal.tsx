import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { UI_COPY } from '../utils/i18n';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  language?: AppLanguage;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  language = 'km',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;
  const t = UI_COPY[language];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div>
          <h2 id="confirm-modal-title" className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{description}</p>
        </div>
        <div className="flex items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            {t.cancelBtn}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            {confirmLabel || t.confirmDeleteBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
