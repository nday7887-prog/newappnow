import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  Copy,
  FileBadge,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  QrCode,
  UserCheck,
  X,
} from 'lucide-react';
import {
  auth,
  consumeGoogleRedirectResult,
  signInWithGoogleSafe,
  signOutFirebase,
  testConnection,
} from './firebase';
import {
  createCloudEntry,
  createCloudPhoto,
  createDefaultSessionMeta,
  deleteCloudEntry,
  deleteCloudPhoto,
  ensureCloudSession,
  fetchPublicCloudSession,
  loadLocalEntries,
  loadLocalMeta,
  loadLocalPhotos,
  loadLocalSessionIndex,
  saveLocalEntries,
  saveLocalMeta,
  saveLocalPhotos,
  subscribeCloudSession,
  subscribeUserSessionsList,
  updateCloudEntry,
  updateCloudPhotoCaption,
  updateCloudSessionMeta,
} from './services/attendanceService';
import type {
  AppendixPhoto,
  AttendanceEntry,
  Gender,
  SessionMeta,
  ToastMessage,
} from './types/attendance';
import {
  BLUEPRINT_LIMITS,
  buildParticipantShareUrl,
  createSeedDemoEntries,
  generateRecordId,
  generateSessionId,
  isValidBlueprintId,
} from './utils/attendanceLogic';
import { exportAttendanceToExcel, exportAttendanceToWord } from './utils/exporters';
import { AttendanceForm } from './components/AttendanceForm';
import { AttendanceTable } from './components/AttendanceTable';
import { ConfirmModal } from './components/ConfirmModal';
import { EditEntryModal } from './components/EditEntryModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrganizerAndReportSection } from './components/OrganizerAndReportSection';
import { QrShareModal } from './components/QrShareModal';
import { SessionsDrawerModal, type SessionListItem } from './components/SessionsDrawerModal';

function getInitialUrlState(): {
  sessionId: string;
  isParticipant: boolean;
  titleParam: string | null;
  dateParam: string | null;
} {
  const url = new URL(window.location.href);
  let sessionId = url.searchParams.get('session') || '';
  if (!sessionId || !isValidBlueprintId(sessionId)) {
    sessionId = generateSessionId();
    try {
      url.searchParams.set('session', sessionId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors in restricted sandboxes
    }
  }
  return {
    sessionId,
    isParticipant: url.searchParams.get('mode') === 'participant',
    titleParam: url.searchParams.get('title'),
    dateParam: url.searchParams.get('date'),
  };
}

function AttendanceAppContent() {
  const initial = useMemo(() => getInitialUrlState(), []);

  const [sessionId, setSessionId] = useState<string>(initial.sessionId);
  const [isParticipantMode, setIsParticipantMode] = useState<boolean>(initial.isParticipant);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isCloudConnected, setIsCloudConnected] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);

  const [meta, setMeta] = useState<SessionMeta>(() => {
    const local = loadLocalMeta(initial.sessionId);
    const base = local || createDefaultSessionMeta(initial.sessionId);
    return {
      ...base,
      title: initial.titleParam || base.title,
      date: initial.dateParam || base.date,
    };
  });
  const [entries, setEntries] = useState<AttendanceEntry[]>(() =>
    loadLocalEntries(initial.sessionId)
  );
  const [photos, setPhotos] = useState<AppendixPhoto[]>(() =>
    loadLocalPhotos(initial.sessionId)
  );
  const [savedSessions, setSavedSessions] = useState<SessionListItem[]>(() =>
    loadLocalSessionIndex()
  );

  // Modals & notifications
  const [qrOpen, setQrOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AttendanceEntry | null>(null);
  const [confirmState, setConfirmState] = useState<
    | { mode: 'single'; entry: AttendanceEntry }
    | { mode: 'all' }
    | null
  >(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const cloudMetaDebounceRef = useRef<number | null>(null);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), message, type });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, type === 'error' ? 5500 : 3200);
    },
    []
  );

  // Boot Firestore connection check, Auth listener, and redirect fallback result
  useEffect(() => {
    void testConnection();
    void consumeGoogleRedirectResult().then((outcome) => {
      if (outcome.user) {
        setUnauthorizedDomain(null);
        showToast(`បានចូលគណនី Google៖ ${outcome.user.email || ''}`, 'success');
      } else if (outcome.unauthorizedDomain) {
        setUnauthorizedDomain(outcome.unauthorizedDomain);
        if (outcome.errorMessage) showToast(outcome.errorMessage, 'error');
      } else if (outcome.errorMessage) {
        showToast(outcome.errorMessage, 'error');
      }
    });
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsubAuth();
  }, [showToast]);

  // Real-time BroadcastChannel sync across local browser tabs
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('khmer_attendance_sync_v2');
    syncChannelRef.current = channel;
    channel.onmessage = (event) => {
      const msg = event.data as {
        type: string;
        sessionId: string;
        entries?: AttendanceEntry[];
        meta?: SessionMeta;
        photos?: AppendixPhoto[];
      };
      if (!msg || msg.sessionId !== sessionId) return;
      if (msg.type === 'entries' && Array.isArray(msg.entries)) {
        setEntries(msg.entries);
      } else if (msg.type === 'meta' && msg.meta) {
        setMeta(msg.meta);
      } else if (msg.type === 'photos' && Array.isArray(msg.photos)) {
        setPhotos(msg.photos);
      }
    };
    return () => {
      channel.close();
      syncChannelRef.current = null;
    };
  }, [sessionId]);

  // Subscribe to Firestore when authenticated with verified Google account,
  // or load public session info for guest QR participants without requiring login
  useEffect(() => {
    if (!authReady) return;

    if (!user || !user.emailVerified) {
      setSavedSessions(loadLocalSessionIndex());
      if (!isParticipantMode) {
        setIsCloudConnected(false);
        return;
      }

      let activeGuest = true;
      setLoadingSession(true);
      void fetchPublicCloudSession(sessionId)
        .then((publicMeta) => {
          if (!activeGuest) return;
          if (publicMeta) {
            setMeta((prev) => ({
              ...prev,
              ownerId: publicMeta.ownerId,
              title: publicMeta.title || prev.title,
              date: publicMeta.date || prev.date,
              isPublicCheckIn: true,
            }));
            setIsCloudConnected(true);
          } else {
            setIsCloudConnected(false);
          }
          setLoadingSession(false);
        })
        .catch(() => {
          if (!activeGuest) return;
          setIsCloudConnected(false);
          setLoadingSession(false);
        });

      return () => {
        activeGuest = false;
      };
    }

    let active = true;
    let unsubSession: (() => void) | null = null;
    let unsubSessionsList: (() => void) | null = null;

    setLoadingSession(true);
    const localSeed = loadLocalMeta(sessionId) || createDefaultSessionMeta(sessionId, user.uid);

    void ensureCloudSession(sessionId, user, localSeed)
      .then((cloudMeta) => {
        if (!active) return;
        setMeta(cloudMeta);
        saveLocalMeta(cloudMeta);
        setIsCloudConnected(true);
        setLoadingSession(false);

        unsubSession = subscribeCloudSession(sessionId, user, cloudMeta.ownerId, {
          onMeta: (m) => {
            setMeta(m);
            saveLocalMeta(m);
          },
          onEntries: (list) => {
            setEntries(list);
            saveLocalEntries(sessionId, list);
          },
          onPhotos: (photoList) => {
            setPhotos(photoList);
            saveLocalPhotos(sessionId, photoList);
          },
          onError: () => {
            setIsCloudConnected(false);
          },
        });

        unsubSessionsList = subscribeUserSessionsList(
          user,
          (list) => setSavedSessions(list),
          () => {}
        );
      })
      .catch(() => {
        if (!active) return;
        setIsCloudConnected(false);
        setLoadingSession(false);
      });

    return () => {
      active = false;
      unsubSession?.();
      unsubSessionsList?.();
    };
  }, [authReady, user, sessionId, isParticipantMode]);

  const shareUrl = useMemo(() => {
    return buildParticipantShareUrl(window.location.href, {
      sessionId,
      title: meta.title,
      date: meta.date,
    });
  }, [sessionId, meta.title, meta.date]);

  const handleMetaChange = useCallback(
    (patch: Partial<SessionMeta>, commitCloud = false) => {
      setMeta((prev) => {
        const next: SessionMeta = {
          ...prev,
          ...patch,
          updatedAtMs: Date.now(),
        };
        saveLocalMeta(next);
        syncChannelRef.current?.postMessage({
          type: 'meta',
          sessionId: next.id,
          meta: next,
        });

        if (isCloudConnected && user) {
          if (cloudMetaDebounceRef.current) {
            window.clearTimeout(cloudMetaDebounceRef.current);
          }
          if (commitCloud) {
            void updateCloudSessionMeta(next.id, next);
          } else {
            cloudMetaDebounceRef.current = window.setTimeout(() => {
              void updateCloudSessionMeta(next.id, next);
            }, 600);
          }
        }
        return next;
      });
    },
    [isCloudConnected, user]
  );

  const handleSubmitEntry = useCallback(
    async (input: {
      fullName: string;
      gender: Gender;
      role: string;
      phone: string;
      signature: string;
    }): Promise<boolean> => {
      const now = Date.now();
      const isVerifiedUser = Boolean(user && user.emailVerified);
      const newEntry: AttendanceEntry = {
        id: generateRecordId('entry'),
        sessionId,
        sessionOwnerId: meta.ownerId || user?.uid || 'local',
        submittedBy: isVerifiedUser && user ? user.uid : isCloudConnected ? 'public_qr' : 'local',
        fullName: input.fullName,
        gender: input.gender,
        role: input.role,
        phone: input.phone,
        signature: input.signature,
        createdAtMs: now,
        updatedAtMs: now,
      };

      if (isCloudConnected) {
        try {
          await createCloudEntry(sessionId, newEntry);
        } catch (err) {
          console.error('Failed to save cloud entry:', err);
          showToast('មិនអាចផ្ញើទិន្នន័យទៅ Cloud បានទេ សូមព្យាយាមម្តងទៀត!', 'error');
          return false;
        }
      }

      setEntries((prev) => {
        const next = [...prev, newEntry];
        saveLocalEntries(sessionId, next);
        syncChannelRef.current?.postMessage({
          type: 'entries',
          sessionId,
          entries: next,
        });
        return next;
      });

      return true;
    },
    [sessionId, meta.ownerId, user, isCloudConnected, showToast]
  );

  const handleSaveEditedEntry = useCallback(
    async (updated: AttendanceEntry) => {
      setEntries((prev) => {
        const next = prev.map((item) => (item.id === updated.id ? updated : item));
        saveLocalEntries(sessionId, next);
        syncChannelRef.current?.postMessage({
          type: 'entries',
          sessionId,
          entries: next,
        });
        return next;
      });

      if (isCloudConnected && user) {
        await updateCloudEntry(sessionId, updated);
      }
      showToast('បានកែប្រែទិន្នន័យដោយជោគជ័យ!', 'success');
    },
    [sessionId, isCloudConnected, user, showToast]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!confirmState) return;
    if (confirmState.mode === 'all') {
      const toDelete = [...entries];
      setEntries([]);
      saveLocalEntries(sessionId, []);
      syncChannelRef.current?.postMessage({
        type: 'entries',
        sessionId,
        entries: [],
      });
      if (isCloudConnected && user) {
        await Promise.all(toDelete.map((item) => deleteCloudEntry(sessionId, item.id)));
      }
      showToast('បានលុបទិន្នន័យទាំងអស់រួចរាល់!', 'success');
    } else {
      const targetId = confirmState.entry.id;
      setEntries((prev) => {
        const next = prev.filter((item) => item.id !== targetId);
        saveLocalEntries(sessionId, next);
        syncChannelRef.current?.postMessage({
          type: 'entries',
          sessionId,
          entries: next,
        });
        return next;
      });
      if (isCloudConnected && user) {
        await deleteCloudEntry(sessionId, targetId);
      }
      showToast('បានលុបអ្នកចូលរួមចេញពីតារាង!', 'success');
    }
    setConfirmState(null);
  }, [confirmState, entries, sessionId, isCloudConnected, user, showToast]);

  const handleAddPhoto = useCallback(
    async (photo: AppendixPhoto) => {
      const photoWithOwner = {
        ...photo,
        ownerId: meta.ownerId || user?.uid || 'local',
      };
      setPhotos((prev) => {
        const next = [...prev, photoWithOwner];
        saveLocalPhotos(sessionId, next);
        syncChannelRef.current?.postMessage({
          type: 'photos',
          sessionId,
          photos: next,
        });
        return next;
      });
      if (isCloudConnected && user) {
        await createCloudPhoto(sessionId, photoWithOwner);
      }
    },
    [meta.ownerId, user, sessionId, isCloudConnected]
  );

  const handleUpdatePhotoCaption = useCallback(
    (photoId: string, caption: string) => {
      setPhotos((prev) => {
        const next = prev.map((p) => (p.id === photoId ? { ...p, caption } : p));
        saveLocalPhotos(sessionId, next);
        return next;
      });
      if (isCloudConnected && user) {
        void updateCloudPhotoCaption(sessionId, photoId, caption);
      }
    },
    [sessionId, isCloudConnected, user]
  );

  const handleRemovePhoto = useCallback(
    async (photoId: string) => {
      setPhotos((prev) => {
        const next = prev.filter((p) => p.id !== photoId);
        saveLocalPhotos(sessionId, next);
        return next;
      });
      if (isCloudConnected && user) {
        await deleteCloudPhoto(sessionId, photoId);
      }
      showToast('បានលុបរូបភាពឧបសម្ព័ន្ធ!', 'info');
    },
    [sessionId, isCloudConnected, user, showToast]
  );

  const handleSwitchSession = useCallback((nextSessionId: string) => {
    setSessionId(nextSessionId);
    const localMeta = loadLocalMeta(nextSessionId) || createDefaultSessionMeta(nextSessionId);
    setMeta(localMeta);
    setEntries(loadLocalEntries(nextSessionId));
    setPhotos(loadLocalPhotos(nextSessionId));
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('session', nextSessionId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
  }, []);

  const handleCreateNewRoom = useCallback(() => {
    const newId = generateSessionId();
    const freshMeta = createDefaultSessionMeta(newId, user?.uid || 'local');
    saveLocalMeta(freshMeta);
    setSavedSessions(loadLocalSessionIndex());
    handleSwitchSession(newId);
    showToast(`បានបង្កើតបន្ទប់ប្រជុំថ្មី៖ ${newId}`, 'success');
  }, [user, handleSwitchSession, showToast]);

  const handleToggleParticipantMode = useCallback((enabled: boolean) => {
    setIsParticipantMode(enabled);
    setQrOpen(false);
    try {
      const url = new URL(window.location.href);
      if (enabled) {
        url.searchParams.set('mode', 'participant');
      } else {
        url.searchParams.delete('mode');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
  }, []);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setUnauthorizedDomain(null);
    try {
      const outcome = await signInWithGoogleSafe();
      if (outcome.redirectStarted) {
        return;
      }
      if (outcome.user) {
        setUnauthorizedDomain(null);
        showToast(`បានចូលគណនី Google៖ ${outcome.user.email || ''}`, 'success');
      } else {
        if (outcome.unauthorizedDomain) {
          setUnauthorizedDomain(outcome.unauthorizedDomain);
        }
        if (outcome.errorMessage) {
          showToast(outcome.errorMessage, 'error');
        }
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutFirebase();
    showToast('បានចាកចេញពីគណនី Google', 'info');
  };

  const handleExportExcel = async () => {
    if (entries.length === 0) {
      showToast('មិនមានទិន្នន័យសម្រាប់ទាញយកទេ សូមបញ្ចូលវត្តមានជាមុនសិន!', 'error');
      return;
    }
    try {
      await exportAttendanceToExcel({ meta, entries, photos });
      showToast('បានទាញយកឯកសារ Excel (.xlsx) ដោយជោគជ័យ!', 'success');
    } catch (err) {
      console.error('Excel export error:', err);
      showToast('មានបញ្ហាក្នុងការបង្កើតឯកសារ Excel!', 'error');
    }
  };

  const handleExportWord = () => {
    if (entries.length === 0) {
      showToast('មិនមានទិន្នន័យសម្រាប់ទាញយកទេ សូមបញ្ចូលវត្តមានជាមុនសិន!', 'error');
      return;
    }
    exportAttendanceToWord({ meta, entries, photos });
    showToast('កំពុងទាញយកឯកសារ Word (.doc)...', 'success');
  };

  const handleSeedDemo = async () => {
    const demoEntries = createSeedDemoEntries(sessionId, user?.uid || 'local');
    setEntries(demoEntries);
    saveLocalEntries(sessionId, demoEntries);
    if (isCloudConnected && user) {
      await Promise.all(demoEntries.map((item) => createCloudEntry(sessionId, item)));
    }
    showToast('បានបញ្ចូលទិន្នន័យគំរូសាកល្បងរួចរាល់!', 'success');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element Brand wordmark */}
          <a
            href={`?session=${sessionId}`}
            onClick={(e) => {
              e.preventDefault();
              handleToggleParticipantMode(false);
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ប្រព័ន្ធចុះវត្តមានឌីជីថល
          </a>

          {/* Zone 2: Concise single-line navigation links (hidden in participant QR mode) */}
          {!isParticipantMode && (
            <nav
              aria-label="ម៉ឺនុយចម្បង"
              className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              <button
                type="button"
                onClick={() => handleToggleParticipantMode(false)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 text-indigo-700 font-semibold"
              >
                ផ្ទាំងគ្រប់គ្រង
              </button>
              <button
                type="button"
                onClick={() => handleToggleParticipantMode(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                ទម្រង់អ្នកចូលរួម
              </button>
              <button
                type="button"
                onClick={() => setSessionsOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                បញ្ជីប្រជុំ
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                QR និងតំណភ្ជាប់
              </button>
            </nav>
          )}

          {/* Zone 3: Primary Account Action (organizers only; participants do not need to sign in) */}
          <div className="flex items-center gap-3 shrink-0">
            {isParticipantMode ? (
              <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                មិនចាំបាច់ចូលគណនីទេ
              </span>
            ) : user ? (
              <div className="flex items-center gap-2.5">
                <span className="hidden sm:inline text-xs font-medium text-slate-700 truncate max-w-[160px]">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>ចាកចេញ</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-4 h-4" />
                <span>{isSigningIn ? 'កំពុងភ្ជាប់...' : 'ចូលគណនី Google'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
        {!isParticipantMode && unauthorizedDomain && (
          <div
            role="alert"
            className="mb-4 bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-xs sm:text-sm text-amber-950">
                <p className="font-semibold">
                  មិនទាន់អាចចូលគណនី Google លើដែន <span className="font-mono">{unauthorizedDomain}</span> បានទេ
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  ដើម្បីប្រើ Google Sign-In លើតំណភ្ជាប់នេះ សូមចូលទៅកាន់{' '}
                  <span className="font-semibold">
                    Firebase Console → Authentication → Settings → Authorized domains
                  </span>{' '}
                  រួចបន្ថែមឈ្មោះដែននេះ។ ទិន្នន័យរបស់អ្នកនៅតែរក្សាទុកក្នុងឧបករណ៍បានធម្មតា។
                </p>
                <div className="pt-0.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(unauthorizedDomain)
                        .then(() => showToast(`បានចម្លង ${unauthorizedDomain}`, 'success'))
                        .catch(() => showToast(unauthorizedDomain, 'info'));
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-medium transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>ចម្លង {unauthorizedDomain}</span>
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUnauthorizedDomain(null)}
              aria-label="បិទការណែនាំ"
              className="p-1 text-amber-700 hover:bg-amber-100 rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {isParticipantMode ? (
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Participant Mode Context Bar */}
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-semibold text-indigo-700">ទម្រង់ចុះវត្តមាន</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{sessionId}</span>
              </div>
              <button
                type="button"
                onClick={() => handleToggleParticipantMode(false)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 whitespace-nowrap"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>ត្រឡប់ទៅផ្ទាំងគ្រប់គ្រងរួម</span>
              </button>
            </div>

            {/* Event Header Card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="h-2 bg-indigo-600" />
              <div className="p-6 space-y-2">
                <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">
                  {meta.title || 'ទម្រង់ចុះវត្តមានសម្រាប់អ្នកចូលរួម'}
                </h1>
                <p className="text-sm text-slate-600">{meta.date}</p>
                <p className="text-xs text-rose-600 pt-2 border-t border-slate-100">
                  * សំណួរដែលមានសញ្ញាផ្កាយត្រូវបំពេញជាចាំបាច់
                </p>
              </div>
            </div>

            <AttendanceForm
              isParticipantMode
              isCloudConnected={isCloudConnected}
              onSubmitEntry={handleSubmitEntry}
              onNotify={showToast}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Workspace Action Toolbar (Exports, QR, Sessions, Participant Preview) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  បន្ទប់ប្រជុំ៖ <span className="font-mono">{sessionId}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isCloudConnected
                    ? 'បានភ្ជាប់ Cloud Firestore'
                    : 'រក្សាទុកក្នុងឧបករណ៍ (Local)'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSessionsOpen(true)}
                  className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>បញ្ជីប្រជុំ</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleParticipantMode(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>សាកល្បងទម្រង់</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4" />
                  <span>QR & Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>ទាញយក Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportWord}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  <span>ទាញយក Word</span>
                </button>
              </div>
            </div>

            {/* Session Event Title & Date Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="eventTitle"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    ចំណងជើងកម្មវិធី / កិច្ចប្រជុំ
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                      <FileBadge className="w-4 h-4" />
                    </span>
                    <input
                      id="eventTitle"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
                      value={meta.title}
                      onChange={(e) => handleMetaChange({ title: e.target.value }, false)}
                      onBlur={() => handleMetaChange({}, true)}
                      placeholder="បញ្ចូលចំណងជើងកម្មវិធី ឬកិច្ចប្រជុំ..."
                      className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="eventDate"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    កាលបរិច្ឆេទ និងទីកន្លែង
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                      <Calendar className="w-4 h-4" />
                    </span>
                    <input
                      id="eventDate"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.DATE_MAX}
                      value={meta.date}
                      onChange={(e) => handleMetaChange({ date: e.target.value }, false)}
                      onBlur={() => handleMetaChange({}, true)}
                      placeholder="ថ្ងៃទី... ខែ... ឆ្នាំ..."
                      className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Primary 2-Column Split: Form Left, Table Right */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5">
                <AttendanceForm
                  isParticipantMode={false}
                  isCloudConnected={isCloudConnected}
                  onSubmitEntry={handleSubmitEntry}
                  onNotify={showToast}
                />
              </div>

              <div className="lg:col-span-7">
                <AttendanceTable
                  entries={entries}
                  loading={loadingSession}
                  onEdit={(entry) => setEditingEntry(entry)}
                  onDeleteSingle={(entry) => setConfirmState({ mode: 'single', entry })}
                  onClearAll={() => setConfirmState({ mode: 'all' })}
                  onSeedDemo={() => void handleSeedDemo()}
                />
              </div>
            </div>

            {/* Organizer Signature & Meeting Report / Photo Appendix */}
            <OrganizerAndReportSection
              meta={meta}
              photos={photos}
              onMetaChange={handleMetaChange}
              onAddPhoto={handleAddPhoto}
              onUpdatePhotoCaption={handleUpdatePhotoCaption}
              onRemovePhoto={handleRemovePhoto}
              onNotify={showToast}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      <QrShareModal
        open={qrOpen}
        sessionId={sessionId}
        eventTitle={meta.title}
        shareUrl={shareUrl}
        onClose={() => setQrOpen(false)}
        onCreateNewRoom={handleCreateNewRoom}
        onPreviewParticipantMode={() => handleToggleParticipantMode(true)}
        onNotify={showToast}
      />

      <SessionsDrawerModal
        open={sessionsOpen}
        currentSessionId={sessionId}
        sessions={savedSessions}
        onSelectSession={handleSwitchSession}
        onCreateNewSession={handleCreateNewRoom}
        onClose={() => setSessionsOpen(false)}
      />

      <EditEntryModal
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSave={handleSaveEditedEntry}
        onNotify={showToast}
      />

      <ConfirmModal
        open={Boolean(confirmState)}
        title={
          confirmState?.mode === 'all'
            ? 'លុបទិន្នន័យវត្តមានទាំងអស់?'
            : 'លុបអ្នកចូលរួមនេះ?'
        }
        description={
          confirmState?.mode === 'all'
            ? 'សកម្មភាពនេះនឹងលុបឈ្មោះអ្នកចូលរួមទាំងអស់ចេញពីតារាង ហើយមិនអាចត្រឡប់វិញបានទេ។'
            : `តើអ្នកពិតជាចង់លុប "${confirmState?.mode === 'single' ? confirmState.entry.fullName : ''}" ចេញពីតារាងវត្តមានមែនទេ?`
        }
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmState(null)}
      />

      {/* Live Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm"
        >
          <div
            className={`px-4 py-3 rounded-xl text-sm font-medium text-white shadow-lg ${
              toast.type === 'success'
                ? 'bg-emerald-600'
                : toast.type === 'error'
                  ? 'bg-rose-600'
                  : 'bg-slate-900'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AttendanceAppContent />
    </ErrorBoundary>
  );
}
