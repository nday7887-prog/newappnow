import React from 'react';
import { Calendar, FolderOpen, Plus, X } from 'lucide-react';

export interface SessionListItem {
  id: string;
  title: string;
  date: string;
  updatedAtMs: number;
}

interface SessionsDrawerModalProps {
  open: boolean;
  currentSessionId: string;
  sessions: readonly SessionListItem[];
  onSelectSession: (sessionId: string) => void;
  onCreateNewSession: () => void;
  onClose: () => void;
}

export function SessionsDrawerModal({
  open,
  currentSessionId,
  sessions,
  onSelectSession,
  onCreateNewSession,
  onClose,
}: SessionsDrawerModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sessions-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 id="sessions-modal-title" className="text-base font-semibold text-slate-900">
                បញ្ជីកិច្ចប្រជុំដែលបានរក្សាទុក
              </h2>
              <p className="text-xs text-slate-500">
                ជ្រើសរើសបន្ទប់ប្រជុំដើម្បីមើល ឬបង្កើតកិច្ចប្រជុំថ្មី
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="បិទបញ្ជីប្រជុំ"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
          {sessions.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-500">
              មិនទាន់មានកិច្ចប្រជុំផ្សេងទៀតទេ។
            </div>
          ) : (
            sessions.map((item) => {
              const isCurrent = item.id === currentSessionId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSession(item.id);
                    onClose();
                  }}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                    isCurrent ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {item.title || 'បញ្ជីវត្តមាន'}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.date || item.id}</span>
                    </p>
                  </div>
                  <span className="text-xs font-medium text-indigo-700 whitespace-nowrap shrink-0">
                    {isCurrent ? 'កំពុងបើក' : 'បើក'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onCreateNewSession();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>បង្កើតកិច្ចប្រជុំថ្មី</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            បិទ
          </button>
        </div>
      </div>
    </div>
  );
}
