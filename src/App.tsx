import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ClipboardList,
  Clock,
  Copy,
  Eye,
  Facebook,
  FileBadge,
  FileDown,
  FileSpreadsheet,
  FileText,
  Files,
  FolderOpen,
  LayoutDashboard,
  Link2,
  Link2Off,
  LogOut,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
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
  approveAdminRequest,
  batchUpdateCloudEntriesRole,
  createCloudEntry,
  createCloudPhoto,
  createDefaultSessionMeta,
  deleteCloudEntry,
  deleteCloudPhoto,
  deleteCloudSessionPermanently,
  duplicateCloudSession,
  ensureCloudSession,
  fetchCloudSessionMeta,
  getLastActiveSessionForUser,
  isSuperAdminEmail,
  loadLocalCustomRoles,
  loadLocalEntries,
  loadLocalMeta,
  loadLocalPhotos,
  loadLocalRoleSortConfig,
  loadLocalSessionIndex,
  permanentlyDeleteLocalSession,
  pruneOrphanPublicEntries,
  rejectAdminRequest,
  restoreLocalSession,
  revokeAdminAccount,
  saveLastActiveSessionForUser,
  saveLocalCustomRoles,
  saveLocalEntries,
  saveLocalMeta,
  saveLocalPhotos,
  saveLocalRoleSortConfig,
  setCloudSessionDeleted,
  softDeleteLocalSession,
  submitAdminAccessRequest,
  subscribeAllAdminRequests,
  subscribeAllApprovedAdmins,
  subscribeCloudSession,
  subscribeMyAdminStatus,
  subscribePublicCloudEntries,
  subscribePublicCloudSession,
  subscribeUserSessionsList,
  syncPublicEntriesAccessFlags,
  updateCloudEntry,
  updateCloudPhotoCaption,
  updateCloudSessionMeta,
} from './services/attendanceService';
import type {
  AdminAccessRequest,
  AdminAccount,
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  ExportScope,
  Gender,
  PdfExportOptions,
  RoleSortConfig,
  SessionMeta,
  ToastMessage,
} from './types/attendance';
import {
  BLUEPRINT_LIMITS,
  buildAvailableRolesList,
  buildDuplicatedEntries,
  buildDuplicatedPhotos,
  buildDuplicatedSessionMeta,
  buildParticipantShareUrl,
  canViewFullOrganizerWorkspace,
  createSeedDemoEntries,
  dedupeEntriesById,
  generateRecordId,
  generateSessionId,
  getReportEnglishRolesMap,
  hasStructuredReportContent,
  isValidBlueprintId,
  mergeRolesInEntries,
  reassignEntriesRole,
} from './utils/attendanceLogic';
import {
  exportAttendanceToExcel,
  exportAttendanceToWord,
  exportReportToPdf,
} from './utils/exporters';
import { getStoredLanguage, saveStoredLanguage, UI_COPY } from './utils/i18n';
import {
  announceRegisteredCount,
  getStoredVoiceEnabled,
  prepareAudioFeedback,
  primeSpeechVoices,
  saveStoredVoiceEnabled,
} from './utils/speechFeedback';
import type {
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from './types/reportTemplates';
import {
  createDefaultSessionReportTemplatesState,
  hasNonStandardTemplateContent,
  loadLocalCustomReportTemplates,
  loadLocalSessionTemplateState,
  saveLocalCustomReportTemplates,
  saveLocalSessionTemplateState,
} from './utils/reportTemplates';
import {
  evaluateAccessSchedule,
  useNowTick,
} from './utils/accessSchedule';
import { AccessControlCard, type ScheduleTarget } from './components/AccessControlCard';
import { AdminRequestsModal } from './components/AdminRequestsModal';
import { AttendanceForm } from './components/AttendanceForm';
import { AttendanceTable } from './components/AttendanceTable';
import { ConfirmModal } from './components/ConfirmModal';
import { EditEntryModal } from './components/EditEntryModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrganizerAndReportSection } from './components/OrganizerAndReportSection';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QrShareModal } from './components/QrShareModal';
import { ReportPreviewModal } from './components/ReportPreviewModal';
import { ReportTemplateBuilderModal } from './components/ReportTemplateBuilderModal';
import { RoleManagerModal } from './components/RoleManagerModal';
import {
  ScheduledAccessNotice,
  ScheduledCountdownBanner,
} from './components/ScheduledAccessNotice';
import { SessionsDrawerModal, type SessionListItem } from './components/SessionsDrawerModal';
import { SocialPostModal } from './components/SocialPostModal';

function getInitialUrlState(): {
  sessionId: string;
  isParticipant: boolean;
  titleParam: string | null;
  locationParam: string | null;
  dateParam: string | null;
} {
  const url = new URL(window.location.href);
  let sessionId = url.searchParams.get('s') || url.searchParams.get('session') || '';
  if (!sessionId || !isValidBlueprintId(sessionId)) {
    sessionId = generateSessionId();
    try {
      url.searchParams.delete('s');
      url.searchParams.set('session', sessionId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors in restricted sandboxes
    }
  }
  const isParticipant =
    url.searchParams.get('p') === '1' || url.searchParams.get('mode') === 'participant';
  return {
    sessionId,
    isParticipant,
    titleParam: url.searchParams.get('title'),
    locationParam: url.searchParams.get('location'),
    dateParam: url.searchParams.get('date'),
  };
}

function formatCloudSaveErrorToast(
  err: unknown,
  lang: AppLanguage,
  fallback: string
): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const isEn = lang === 'en';
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return isEn
      ? 'Cloud quota exceeded (resets daily at midnight Pacific). Saved locally.'
      : 'កូតា Cloud ពេញបណ្តោះអាសន្ន (កំណត់ឡើងវិញរៀងរាល់ថ្ងៃម៉ោង 12 យប់ Pacific)។ ទិន្នន័យត្រូវបានរក្សាទុកក្នុងឧបករណ៍។';
  }
  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return isEn
      ? 'No permission to save this room to Cloud. Please sign in again with an approved Admin account.'
      : 'គ្មានសិទ្ធិផ្ញើទិន្នន័យទៅ Cloud ទេ។ សូមពិនិត្យការចូលគណនី Admin ម្តងទៀត!';
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('timed out')
  ) {
    return isEn
      ? 'Network offline or unstable. Changes saved locally — please retry when online.'
      : 'អ៊ីនធឺណិតដាច់ ឬយឺត។ ទិន្នន័យត្រូវបានរក្សាទុកក្នុងឧបករណ៍ — សូមព្យាយាមម្តងទៀតពេលមានសេវា!';
  }
  return fallback;
}

function AttendanceAppContent() {
  const initial = useMemo(() => getInitialUrlState(), []);

  const [language, setLanguage] = useState<AppLanguage>(() => getStoredLanguage());
  const t = UI_COPY[language];

  const [sessionId, setSessionId] = useState<string>(initial.sessionId);
  const [isParticipantMode, setIsParticipantMode] = useState<boolean>(initial.isParticipant);
  const [enteredViaParticipantLink, setEnteredViaParticipantLink] = useState<boolean>(() => {
    if (initial.isParticipant) {
      try {
        sessionStorage.setItem(`qr_participant_${initial.sessionId}`, '1');
      } catch {
        // Ignore storage errors
      }
      return true;
    }
    try {
      return sessionStorage.getItem(`qr_participant_${initial.sessionId}`) === '1';
    } catch {
      return false;
    }
  });
  const [user, setUser] = useState<User | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminStatusReady, setAdminStatusReady] = useState(false);
  const [myAdminRequest, setMyAdminRequest] = useState<AdminAccessRequest | null>(null);
  const [allAdminRequests, setAllAdminRequests] = useState<AdminAccessRequest[]>([]);
  const [allApprovedAdmins, setAllApprovedAdmins] = useState<AdminAccount[]>([]);
  const [reqOrganization, setReqOrganization] = useState('');
  const [reqNote, setReqNote] = useState('');
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);
  const [authRefreshNonce, setAuthRefreshNonce] = useState(0);
  const [sessionRetryNonce, setSessionRetryNonce] = useState(0);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isCloudConnected, setIsCloudConnected] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const autoReloadedUidRef = useRef<string | null>(null);

  const [meta, setMeta] = useState<SessionMeta>(() => {
    const base =
      initial.isParticipant || enteredViaParticipantLink
        ? loadLocalMeta(initial.sessionId, 'guest') ||
          createDefaultSessionMeta(initial.sessionId, 'guest')
        : createDefaultSessionMeta(initial.sessionId, 'unauthenticated');
    return {
      ...base,
      title: initial.titleParam || base.title,
      reportLocation: initial.locationParam || base.reportLocation,
      date: initial.dateParam || base.date,
    };
  });
  const [entries, setEntries] = useState<AttendanceEntry[]>(() =>
    initial.isParticipant || enteredViaParticipantLink
      ? loadLocalEntries(initial.sessionId, 'guest')
      : []
  );
  const [photos, setPhotos] = useState<AppendixPhoto[]>(() =>
    initial.isParticipant || enteredViaParticipantLink
      ? loadLocalPhotos(initial.sessionId, 'guest')
      : []
  );
  const [savedSessions, setSavedSessions] = useState<SessionListItem[]>([]);
  const [adminVoiceEnabled, setAdminVoiceEnabled] = useState<boolean>(() =>
    getStoredVoiceEnabled()
  );
  const [customRoles, setCustomRoles] = useState<string[]>(() => loadLocalCustomRoles('guest'));
  const [roleSortConfig, setRoleSortConfig] = useState<RoleSortConfig>(() =>
    loadLocalRoleSortConfig('guest')
  );
  const [customReportTemplates, setCustomReportTemplates] = useState<ReportTemplateSchema[]>(() =>
    loadLocalCustomReportTemplates('guest')
  );
  const [templateState, setTemplateState] = useState<SessionReportTemplatesState>(() =>
    createDefaultSessionReportTemplatesState()
  );
  const [templateBuilderOpen, setTemplateBuilderOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);

  // Modals & notifications
  const [qrOpen, setQrOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [adminApprovalsOpen, setAdminApprovalsOpen] = useState(false);
  const [roleManagerOpen, setRoleManagerOpen] = useState(false);
  const [roleManagerInitialRole, setRoleManagerInitialRole] = useState<string | null>(null);
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false);
  const [socialPostOpen, setSocialPostOpen] = useState(false);
  const [previewScope, setPreviewScope] = useState<ExportScope>('both');
  const [previewIntendedFormat, setPreviewIntendedFormat] = useState<
    'word' | 'excel' | 'pdf' | null
  >(null);
  const [editingEntry, setEditingEntry] = useState<AttendanceEntry | null>(null);
  const [inspectedAdmin, setInspectedAdmin] = useState<AdminAccount | null>(null);
  const [inspectedSessions, setInspectedSessions] = useState<SessionListItem[]>([]);
  const [inspectedSessionId, setInspectedSessionId] = useState<string | null>(null);
  const [inspectedMeta, setInspectedMeta] = useState<SessionMeta | null>(null);
  const [inspectedEntries, setInspectedEntries] = useState<AttendanceEntry[]>([]);
  const [inspectedPhotos, setInspectedPhotos] = useState<AppendixPhoto[]>([]);
  const [inspectedLoading, setInspectedLoading] = useState(false);
  const [highlightedParticipantId, setHighlightedParticipantId] = useState('');
  const [highlightedParticipantName, setHighlightedParticipantName] = useState('');
  const [highlightNonce, setHighlightNonce] = useState(0);
  const lastSubmittedEntryRef = useRef<{ id: string; fullName: string } | null>(null);
  const [confirmState, setConfirmState] = useState<
    | { mode: 'single'; entry: AttendanceEntry }
    | { mode: 'all' }
    | { mode: 'session_permanent'; session: SessionListItem }
    | null
  >(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const cloudMetaDebounceRef = useRef<number | null>(null);
  const localMetaDebounceRef = useRef<number | null>(null);
  const lastLocalMetaEditAtRef = useRef<number>(0);
  const hasPendingCloudMetaRef = useRef<boolean>(false);
  const cloudReadySessionIdRef = useRef<string>('');
  const metaWriteSeqRef = useRef<number>(0);
  const metaRef = useRef<SessionMeta>(meta);
  metaRef.current = meta;
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const activeAuthUidRef = useRef<string | null>(null);
  const knownRemoteSessionRef = useRef<{ sessionId: string; ids: Set<string>; initialized: boolean }>({
    sessionId: '',
    ids: new Set(),
    initialized: false,
  });
  const adminVoiceEnabledRef = useRef<boolean>(adminVoiceEnabled);
  adminVoiceEnabledRef.current = adminVoiceEnabled;
  const entriesCountRef = useRef<number>(entries.length);
  entriesCountRef.current = entries.length;
  const languageRef = useRef<AppLanguage>(language);
  languageRef.current = language;

  const handleLanguageChange = useCallback((nextLang: AppLanguage) => {
    setLanguage(nextLang);
    saveStoredLanguage(nextLang);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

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

  const refreshFirebaseUser = useCallback(async (targetUser: User): Promise<boolean> => {
    try {
      await targetUser.reload();
      await targetUser.getIdToken(true);
    } catch {
      // Ignore transient network errors during token/profile reload
    }
    const refreshed = auth.currentUser || targetUser;
    const verified = Boolean(refreshed.emailVerified);
    setUser(refreshed);
    setIsEmailVerified(verified);
    setAuthRefreshNonce((n) => n + 1);
    if (verified) {
      setIsSuperAdmin(isSuperAdminEmail(refreshed.email));
      setAdminStatusReady(false);
    } else {
      setIsAdminUser(false);
      setIsSuperAdmin(false);
      setMyAdminRequest(null);
      setAdminStatusReady(true);
    }
    return verified;
  }, []);

  // Boot Firestore connection check, Auth listener, and redirect fallback result
  useEffect(() => {
    let active = true;
    void testConnection();
    void consumeGoogleRedirectResult().then(async (outcome) => {
      if (!active) return;
      if (outcome.user) {
        if (!outcome.user.emailVerified) {
          await refreshFirebaseUser(outcome.user);
        }
        setUnauthorizedDomain(null);
        showToast(`${UI_COPY[getStoredLanguage()].toastSignedIn} ${outcome.user.email || ''}`, 'success');
      } else if (outcome.unauthorizedDomain) {
        setUnauthorizedDomain(outcome.unauthorizedDomain);
        if (outcome.errorMessage) showToast(outcome.errorMessage, 'error');
      } else if (outcome.errorMessage) {
        showToast(outcome.errorMessage, 'error');
      }
    });
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setIsEmailVerified(Boolean(firebaseUser?.emailVerified));
      setAuthReady(true);
      if (!firebaseUser) {
        autoReloadedUidRef.current = null;
        setIsCheckingAuth(false);
        setIsAdminUser(false);
        setIsSuperAdmin(false);
        setMyAdminRequest(null);
        setAdminStatusReady(true);
        return;
      }
      if (!firebaseUser.emailVerified) {
        setIsAdminUser(false);
        setIsSuperAdmin(false);
        setMyAdminRequest(null);
        setAdminStatusReady(true);
        if (autoReloadedUidRef.current !== firebaseUser.uid) {
          autoReloadedUidRef.current = firebaseUser.uid;
          setIsCheckingAuth(true);
          void refreshFirebaseUser(firebaseUser).finally(() => {
            if (active) setIsCheckingAuth(false);
          });
        }
      } else {
        autoReloadedUidRef.current = firebaseUser.uid;
        setIsCheckingAuth(false);
        setIsSuperAdmin(isSuperAdminEmail(firebaseUser.email));
        setAdminStatusReady(false);
      }
    });
    return () => {
      active = false;
      unsubAuth();
    };
  }, [showToast, refreshFirebaseUser]);

  // Subscribe to real-time admin approval & request status for signed-in Google user
  useEffect(() => {
    if (!user || !isEmailVerified) return;
    setAdminStatusReady(false);
    const unsubStatus = subscribeMyAdminStatus(user, {
      onStatus: ({ isApproved, isSuperAdmin: superFlag, request }) => {
        setIsAdminUser(isApproved);
        setIsSuperAdmin(superFlag);
        setMyAdminRequest(request);
        if (request) {
          setReqOrganization((prev) => prev || request.organization);
          setReqNote((prev) => prev || request.note);
        }
        setAdminStatusReady(true);
      },
      onError: () => {
        setAdminStatusReady(true);
      },
    });
    return () => unsubStatus();
  }, [user, isEmailVerified, authRefreshNonce]);

  // Subscribe to all admin requests & approved admin accounts for Super Admin
  useEffect(() => {
    if (!user || !isEmailVerified || !isSuperAdmin) {
      setAllAdminRequests([]);
      setAllApprovedAdmins([]);
      setAdminApprovalsOpen(false);
      return;
    }
    const unsubReqs = subscribeAllAdminRequests(setAllAdminRequests);
    const unsubAdmins = subscribeAllApprovedAdmins(setAllApprovedAdmins);
    return () => {
      unsubReqs();
      unsubAdmins();
    };
  }, [user, isEmailVerified, isSuperAdmin, authRefreshNonce]);

  const pendingAdminRequestsCount = useMemo(
    () => allAdminRequests.filter((r) => r.status === 'pending').length,
    [allAdminRequests]
  );

  const enRolesMap = useMemo(
    () => (language === 'en' ? getReportEnglishRolesMap(meta) : undefined),
    [language, meta]
  );

  const storageScopeUid = user && isEmailVerified ? user.uid : 'guest';

  useEffect(() => {
    setCustomRoles(loadLocalCustomRoles(storageScopeUid));
    setRoleSortConfig(loadLocalRoleSortConfig(storageScopeUid));
    setCustomReportTemplates(loadLocalCustomReportTemplates(storageScopeUid));
  }, [storageScopeUid]);

  useEffect(() => {
    setTemplateState(
      loadLocalSessionTemplateState(sessionId, storageScopeUid, metaRef.current)
    );
  }, [sessionId, storageScopeUid]);

  const handleTemplateStateChange = useCallback(
    (next: SessionReportTemplatesState) => {
      setTemplateState(next);
      saveLocalSessionTemplateState(sessionId, next, storageScopeUid);
    },
    [sessionId, storageScopeUid]
  );

  const handleSaveCustomTemplate = useCallback(
    (template: ReportTemplateSchema, activate = false) => {
      setCustomReportTemplates((prev) => {
        const exists = prev.some((item) => item.id === template.id);
        const next = exists
          ? prev.map((item) => (item.id === template.id ? template : item))
          : [...prev, template];
        saveLocalCustomReportTemplates(next, storageScopeUid);
        return next;
      });
      if (activate) {
        setTemplateState((prev) => {
          const next = { ...prev, activeTemplateId: template.id };
          saveLocalSessionTemplateState(sessionId, next, storageScopeUid);
          return next;
        });
      }
    },
    [sessionId, storageScopeUid]
  );

  const handleDeleteCustomTemplate = useCallback(
    (templateId: string) => {
      setCustomReportTemplates((prev) => {
        const next = prev.filter((item) => item.id !== templateId);
        saveLocalCustomReportTemplates(next, storageScopeUid);
        return next;
      });
      setTemplateState((prev) => {
        if (prev.activeTemplateId !== templateId) return prev;
        const next = { ...prev, activeTemplateId: 'standard_workshop' };
        saveLocalSessionTemplateState(sessionId, next, storageScopeUid);
        return next;
      });
    },
    [sessionId, storageScopeUid]
  );

  const availableRoles = useMemo(
    () => buildAvailableRolesList(entries, customRoles, roleSortConfig),
    [entries, customRoles, roleSortConfig]
  );

  const canViewFullDashboard = useMemo(
    () =>
      canViewFullOrganizerWorkspace({
        isSignedInVerified: Boolean(user && isEmailVerified),
        userUid: user?.uid,
        userEmail: user?.email,
        isAdminUser,
        sessionOwnerId: meta.ownerId,
        enteredViaParticipantLink,
      }),
    [user, isEmailVerified, isAdminUser, meta.ownerId, enteredViaParticipantLink]
  );

  const handleToggleAdminVoice = useCallback(
    (next: boolean) => {
      setAdminVoiceEnabled(next);
      saveStoredVoiceEnabled(next);
      if (next && !isParticipantMode && canViewFullDashboard) {
        prepareAudioFeedback(language);
        announceRegisteredCount(entriesCountRef.current, language);
      }
    },
    [isParticipantMode, canViewFullDashboard, language]
  );

  // Unlock Admin Web Audio on first dashboard interaction so real-time QR check-in alerts sound reliably
  useEffect(() => {
    if (isParticipantMode || !canViewFullDashboard || !adminVoiceEnabled) return;
    primeSpeechVoices(language);
    const unlockOnce = () => {
      prepareAudioFeedback(language);
      window.removeEventListener('pointerdown', unlockOnce, true);
    };
    window.addEventListener('pointerdown', unlockOnce, true);
    return () => {
      window.removeEventListener('pointerdown', unlockOnce, true);
    };
  }, [isParticipantMode, canViewFullDashboard, adminVoiceEnabled, language]);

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
        setEntries(dedupeEntriesById(msg.entries));
      } else if (msg.type === 'meta' && msg.meta) {
        if (
          !hasPendingCloudMetaRef.current &&
          Date.now() - lastLocalMetaEditAtRef.current >= 1500
        ) {
          metaRef.current = msg.meta;
          setMeta(msg.meta);
        }
      } else if (msg.type === 'photos' && Array.isArray(msg.photos)) {
        setPhotos(msg.photos);
      }
    };
    return () => {
      channel.close();
      syncChannelRef.current = null;
    };
  }, [sessionId]);

  // Subscribe to Firestore when authenticated with verified approved admin account,
  // or load public session info & non-PII public roster for QR participants
  useEffect(() => {
    if (!authReady) return;

    const isVerifiedAccount = Boolean(user && isEmailVerified);
    if (isVerifiedAccount && !adminStatusReady) {
      return;
    }

    if (!isVerifiedAccount || !isAdminUser) {
      if (!isVerifiedAccount && activeAuthUidRef.current !== null) {
        activeAuthUidRef.current = null;
        knownRemoteSessionRef.current = { sessionId: '', ids: new Set(), initialized: false };
        setEntries([]);
        setPhotos([]);
        setSavedSessions([]);
        setMeta(createDefaultSessionMeta(sessionId, 'unauthenticated'));
      }

      if (!isParticipantMode && !enteredViaParticipantLink) {
        setSavedSessions([]);
        setEntries([]);
        setPhotos([]);
        setIsCloudConnected(false);
        setLoadingSession(false);
        return;
      }
      setSavedSessions([]);

      let activeGuest = true;
      let unsubPublicEntries: (() => void) | null = null;
      const detachPublicEntries = () => {
        if (unsubPublicEntries) {
          unsubPublicEntries();
          unsubPublicEntries = null;
        }
      };

      setLoadingSession(true);
      const unsubPublicSession = subscribePublicCloudSession(sessionId, (result) => {
        if (!activeGuest) return;
        if (result.status === 'ok') {
          const publicMeta = result.meta;
          setMeta((prev) => ({
            ...prev,
            ownerId: publicMeta.ownerId,
            title: publicMeta.title || prev.title,
            reportTitle: publicMeta.reportTitle || prev.reportTitle,
            reportLocation: publicMeta.reportLocation || prev.reportLocation,
            date: publicMeta.date || prev.date,
            isPublicCheckIn: publicMeta.isPublicCheckIn,
            allowParticipantViewList: publicMeta.allowParticipantViewList ?? true,
            checkInOpenAtMs: publicMeta.checkInOpenAtMs ?? 0,
            checkInCloseAtMs: publicMeta.checkInCloseAtMs ?? 0,
            viewListOpenAtMs: publicMeta.viewListOpenAtMs ?? 0,
            viewListCloseAtMs: publicMeta.viewListCloseAtMs ?? 0,
          }));
          setIsCloudConnected(true);
          if (!isParticipantMode) {
            if (publicMeta.allowParticipantViewList === false) {
              detachPublicEntries();
              setEntries([]);
              saveLocalEntries(sessionId, [], 'guest');
              setLoadingSession(false);
              return;
            }
            if (!unsubPublicEntries) {
              unsubPublicEntries = subscribePublicCloudEntries(
                sessionId,
                (publicList) => {
                  if (!activeGuest) return;
                  const deduped = dedupeEntriesById(publicList);
                  setEntries(deduped);
                  saveLocalEntries(sessionId, deduped, 'guest');
                  setLoadingSession(false);
                },
                () => {
                  if (activeGuest) setLoadingSession(false);
                }
              );
            }
            return;
          }
          detachPublicEntries();
        } else if (result.status === 'closed') {
          detachPublicEntries();
          setMeta((prev) => ({
            ...prev,
            isPublicCheckIn: false,
            allowParticipantViewList: false,
          }));
          setEntries([]);
          saveLocalEntries(sessionId, [], 'guest');
          setIsCloudConnected(false);
        } else {
          detachPublicEntries();
          setIsCloudConnected(false);
        }
        setLoadingSession(false);
      });

      return () => {
        activeGuest = false;
        detachPublicEntries();
        unsubPublicSession();
      };
    }

    if (!user) return;

    // Account switched or freshly signed in: isolate state & switch to this admin's own room
    const switchedAccount = activeAuthUidRef.current !== user.uid;
    if (switchedAccount) {
      activeAuthUidRef.current = user.uid;
      knownRemoteSessionRef.current = { sessionId: '', ids: new Set(), initialized: false };
      setEntries([]);
      setPhotos([]);
      setSavedSessions(loadLocalSessionIndex(user.uid));

      if (!isParticipantMode && !enteredViaParticipantLink) {
        const lastOwnedSession = getLastActiveSessionForUser(user.uid);
        const userHasCurrentLocally = Boolean(loadLocalMeta(sessionId, user.uid));
        if (!userHasCurrentLocally && lastOwnedSession && lastOwnedSession !== sessionId) {
          setSessionId(lastOwnedSession);
          try {
            const url = new URL(window.location.href);
            url.searchParams.set('session', lastOwnedSession);
            window.history.replaceState({}, '', url.toString());
          } catch {
            // Ignore history errors
          }
          return;
        }
      }
    }

    let active = true;
    let unsubSession: (() => void) | null = null;
    let unsubSessionsList: (() => void) | null = null;

    setLoadingSession(true);
    cloudReadySessionIdRef.current = '';
    const localSeed =
      loadLocalMeta(sessionId, user.uid) || createDefaultSessionMeta(sessionId, user.uid);

    void ensureCloudSession(sessionId, user, localSeed)
      .then((ensureResult) => {
        if (!active) return;
        if (ensureResult.status === 'foreign_owner') {
          if (isParticipantMode || enteredViaParticipantLink) {
            setLoadingSession(false);
            return;
          }
          const fallbackOwned = getLastActiveSessionForUser(user.uid);
          const nextOwnId =
            fallbackOwned && fallbackOwned !== sessionId ? fallbackOwned : generateSessionId();
          saveLastActiveSessionForUser(user.uid, nextOwnId);
          setSessionId(nextOwnId);
          setMeta(createDefaultSessionMeta(nextOwnId, user.uid));
          setEntries([]);
          setPhotos([]);
          try {
            const url = new URL(window.location.href);
            url.searchParams.set('session', nextOwnId);
            window.history.replaceState({}, '', url.toString());
          } catch {
            // Ignore history errors
          }
          setLoadingSession(false);
          return;
        }

        const cloudMeta = ensureResult.meta;
        saveLastActiveSessionForUser(user.uid, cloudMeta.id);
        const curLocal = metaRef.current;
        const bufferedPatch =
          curLocal.id === cloudMeta.id && hasPendingCloudMetaRef.current
            ? { ...pendingMetaPatchRef.current }
            : null;
        const hydratedMeta: SessionMeta =
          bufferedPatch && Object.keys(bufferedPatch).length > 0
            ? { ...cloudMeta, ...bufferedPatch, updatedAtMs: Math.max(cloudMeta.updatedAtMs, curLocal.updatedAtMs) }
            : cloudMeta;
        metaRef.current = hydratedMeta;
        setMeta(hydratedMeta);
        saveLocalMeta(hydratedMeta, user.uid);
        cloudReadySessionIdRef.current = cloudMeta.id;
        setIsCloudConnected(true);
        setLoadingSession(false);

        if (
          bufferedPatch &&
          Object.keys(bufferedPatch).length > 0 &&
          (!cloudMeta.ownerId || cloudMeta.ownerId === 'local' || cloudMeta.ownerId === user.uid)
        ) {
          pendingMetaPatchRef.current = {};
          const seq = ++metaWriteSeqRef.current;
          void updateCloudSessionMeta(cloudMeta.id, hydratedMeta, bufferedPatch)
            .catch((err) => {
              console.error('Failed to flush buffered session metadata:', err);
              showToast(formatCloudSaveErrorToast(err, languageRef.current, t.toastCloudSaveError), 'error');
            })
            .finally(() => {
              if (metaWriteSeqRef.current === seq) {
                hasPendingCloudMetaRef.current = false;
              }
            });
        }

        unsubSession = subscribeCloudSession(sessionId, user, cloudMeta.ownerId, isAdminUser, {
          onMeta: (m, isLocalEcho) => {
            if (
              isLocalEcho ||
              hasPendingCloudMetaRef.current ||
              Date.now() - lastLocalMetaEditAtRef.current < 2000
            ) {
              return;
            }
            const cur = metaRef.current;
            if (m.id === cur.id && m.updatedAtMs < cur.updatedAtMs) {
              return;
            }
            metaRef.current = m;
            setMeta(m);
            saveLocalMeta(m, user.uid);
          },
          onEntries: (list) => {
            const tracker = knownRemoteSessionRef.current;
            if (tracker.sessionId !== sessionId) {
              tracker.sessionId = sessionId;
              tracker.ids = new Set(list.map((item) => item.id));
              tracker.initialized = true;
            } else if (!tracker.initialized) {
              list.forEach((item) => tracker.ids.add(item.id));
              tracker.initialized = true;
            } else {
              const newlyArrived = list.filter(
                (item) => !tracker.ids.has(item.id) && item.submittedBy !== user.uid
              );
              list.forEach((item) => tracker.ids.add(item.id));
              if (
                newlyArrived.length > 0 &&
                !isParticipantMode &&
                adminVoiceEnabledRef.current
              ) {
                announceRegisteredCount(list.length, languageRef.current);
              }
            }
            const dedupedList = dedupeEntriesById(list);
            setEntries(dedupedList);
            saveLocalEntries(sessionId, dedupedList, user.uid);
          },
          onPhotos: (photoList) => {
            setPhotos(photoList);
            saveLocalPhotos(sessionId, photoList, user.uid);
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
      .catch((err) => {
        if (!active) return;
        console.error('Failed to ensure cloud session:', err);
        setIsCloudConnected(false);
        if (!isParticipantMode && !enteredViaParticipantLink) {
          const fallbackMeta =
            loadLocalMeta(sessionId, user.uid) || createDefaultSessionMeta(sessionId, user.uid);
          const ownedFallback: SessionMeta =
            fallbackMeta.ownerId === user.uid ? fallbackMeta : { ...fallbackMeta, ownerId: user.uid };
          metaRef.current = ownedFallback;
          setMeta(ownedFallback);
          saveLocalMeta(ownedFallback, user.uid);
          setEntries(dedupeEntriesById(loadLocalEntries(sessionId, user.uid)));
          setPhotos(loadLocalPhotos(sessionId, user.uid));
          showToast(UI_COPY[languageRef.current].toastCloudLoadFallback, 'error');
        }
        setLoadingSession(false);
      });

    return () => {
      active = false;
      unsubSession?.();
      unsubSessionsList?.();
    };
  }, [
    authReady,
    adminStatusReady,
    user,
    isEmailVerified,
    authRefreshNonce,
    sessionRetryNonce,
    isAdminUser,
    sessionId,
    isParticipantMode,
    enteredViaParticipantLink,
    showToast,
  ]);

  const isInspectingSubAdmin = Boolean(isSuperAdmin && inspectedAdmin);

  // Super Admin read-only inspection: list selected sub-admin's sessions
  useEffect(() => {
    if (!isSuperAdmin || !user || !inspectedAdmin) {
      setInspectedSessions([]);
      setInspectedSessionId(null);
      setInspectedMeta(null);
      setInspectedEntries([]);
      setInspectedPhotos([]);
      setInspectedLoading(false);
      return;
    }

    setInspectedLoading(true);
    const unsubList = subscribeUserSessionsList(
      user,
      (list) => {
        setInspectedSessions(list);
        setInspectedSessionId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev;
          const firstActive = list.find((s) => !s.isDeleted);
          return firstActive ? firstActive.id : null;
        });
        if (list.every((s) => s.isDeleted)) {
          setInspectedLoading(false);
        }
      },
      () => {
        setInspectedLoading(false);
      },
      inspectedAdmin.uid
    );

    return () => {
      unsubList();
    };
  }, [isSuperAdmin, user, inspectedAdmin]);

  // Super Admin read-only inspection: subscribe to selected sub-admin session details
  useEffect(() => {
    if (!isSuperAdmin || !user || !inspectedAdmin || !inspectedSessionId) {
      setInspectedMeta(null);
      setInspectedEntries([]);
      setInspectedPhotos([]);
      return;
    }

    let active = true;
    setInspectedLoading(true);
    void fetchCloudSessionMeta(inspectedSessionId).then((fetched) => {
      if (!active) return;
      if (fetched) {
        setInspectedMeta(fetched);
      }
      setInspectedLoading(false);
    });

    const unsubSession = subscribeCloudSession(
      inspectedSessionId,
      user,
      inspectedAdmin.uid,
      true,
      {
        onMeta: (m) => {
          if (!active) return;
          setInspectedMeta(m);
        },
        onEntries: (list) => {
          if (!active) return;
          setInspectedEntries(dedupeEntriesById(list));
          setInspectedLoading(false);
        },
        onPhotos: (photoList) => {
          if (!active) return;
          setInspectedPhotos(photoList);
        },
        onError: () => {
          if (!active) return;
          setInspectedLoading(false);
        },
      },
      { readOnlyOversight: true }
    );

    return () => {
      active = false;
      unsubSession();
    };
  }, [isSuperAdmin, user, inspectedAdmin, inspectedSessionId]);

  const activeMeta = isInspectingSubAdmin
    ? inspectedMeta || createDefaultSessionMeta(inspectedSessionId || 'none', inspectedAdmin?.uid || '')
    : meta;
  const activeEntries = isInspectingSubAdmin ? inspectedEntries : entries;
  const activePhotos = isInspectingSubAdmin ? inspectedPhotos : photos;
  const activeEnRolesMap = useMemo(
    () => (language === 'en' ? getReportEnglishRolesMap(activeMeta) : undefined),
    [language, activeMeta]
  );

  const shareUrl = useMemo(() => {
    return buildParticipantShareUrl(window.location.href, {
      sessionId,
    });
  }, [sessionId]);

  // Keep document title & OpenGraph tags synced client-side as meeting metadata loads or updates
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const baseAppTitle = 'ប្រព័ន្ធចុះវត្តមានឌីជីថល - Digital Attendance';
    const meetingTitle = (activeMeta.reportTitle || activeMeta.title || '').trim();
    const locationText = (activeMeta.reportLocation || '').trim();
    const dateText = (activeMeta.date || '').trim();
    const fullTitle = meetingTitle ? `${meetingTitle} | ${baseAppTitle}` : baseAppTitle;
    const descParts: string[] = [];
    if (locationText) descParts.push(`📍 ${locationText}`);
    if (dateText) descParts.push(`📅 ${dateText}`);
    const fullDesc =
      descParts.length > 0 ? `${descParts.join(' · ')} — ${baseAppTitle}` : baseAppTitle;

    document.title = fullTitle;
    const setMetaTag = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    setMetaTag('meta[property="og:title"]', fullTitle);
    setMetaTag('meta[property="og:description"]', fullDesc);
    setMetaTag('meta[property="og:url"]', shareUrl);
    setMetaTag('meta[name="twitter:title"]', fullTitle);
    setMetaTag('meta[name="twitter:description"]', fullDesc);
  }, [activeMeta.reportTitle, activeMeta.title, activeMeta.reportLocation, activeMeta.date, shareUrl]);

  const pendingMetaPatchRef = useRef<Partial<SessionMeta>>({});

  useEffect(() => {
    if (localMetaDebounceRef.current) {
      window.clearTimeout(localMetaDebounceRef.current);
      localMetaDebounceRef.current = null;
    }
    if (cloudMetaDebounceRef.current) {
      window.clearTimeout(cloudMetaDebounceRef.current);
      cloudMetaDebounceRef.current = null;
    }
    pendingMetaPatchRef.current = {};
    hasPendingCloudMetaRef.current = false;
  }, [sessionId, user?.uid, isInspectingSubAdmin]);

  const handleMetaChange = useCallback(
    (patch: Partial<SessionMeta>, commitCloud = false) => {
      if (isInspectingSubAdmin) return;
      const hasPatchKeys = Object.keys(patch).length > 0;
      if (!hasPatchKeys && !commitCloud) return;

      const flushCloud = (target: SessionMeta, patchToSend?: Partial<SessionMeta>) => {
        if (!user) return;
        if (!isCloudConnected || cloudReadySessionIdRef.current !== target.id) {
          // Keep edits buffered until ensureCloudSession finishes creating/loading this session doc
          hasPendingCloudMetaRef.current = true;
          return;
        }
        if (target.ownerId && target.ownerId !== 'local' && target.ownerId !== 'guest' && target.ownerId !== user.uid) {
          hasPendingCloudMetaRef.current = false;
          pendingMetaPatchRef.current = {};
          return;
        }
        const effectivePatch =
          patchToSend && Object.keys(patchToSend).length > 0 ? { ...patchToSend } : undefined;
        pendingMetaPatchRef.current = {};
        const seq = ++metaWriteSeqRef.current;
        void updateCloudSessionMeta(target.id, target, effectivePatch)
          .catch((err) => {
            console.error('Failed to update session metadata:', err);
            showToast(formatCloudSaveErrorToast(err, languageRef.current, t.toastCloudSaveError), 'error');
          })
          .finally(() => {
            if (metaWriteSeqRef.current === seq) {
              hasPendingCloudMetaRef.current = false;
            }
          });
      };

      if (!hasPatchKeys && commitCloud) {
        if (localMetaDebounceRef.current) {
          window.clearTimeout(localMetaDebounceRef.current);
          localMetaDebounceRef.current = null;
        }
        if (cloudMetaDebounceRef.current) {
          window.clearTimeout(cloudMetaDebounceRef.current);
          cloudMetaDebounceRef.current = null;
        }
        if (!hasPendingCloudMetaRef.current) return;
        const current = metaRef.current;
        saveLocalMeta(current, storageScopeUid);
        if (!user) {
          setSavedSessions(loadLocalSessionIndex(storageScopeUid));
          hasPendingCloudMetaRef.current = false;
          pendingMetaPatchRef.current = {};
        } else {
          flushCloud(current, pendingMetaPatchRef.current);
        }
        return;
      }

      const prev = metaRef.current;
      const next: SessionMeta = {
        ...prev,
        ...patch,
        updatedAtMs: Date.now(),
      };
      metaRef.current = next;
      pendingMetaPatchRef.current = { ...pendingMetaPatchRef.current, ...patch };
      lastLocalMetaEditAtRef.current = next.updatedAtMs;
      hasPendingCloudMetaRef.current = true;
      setMeta(next);

      if (localMetaDebounceRef.current) {
        window.clearTimeout(localMetaDebounceRef.current);
        localMetaDebounceRef.current = null;
      }
      if (cloudMetaDebounceRef.current) {
        window.clearTimeout(cloudMetaDebounceRef.current);
        cloudMetaDebounceRef.current = null;
      }

      if (commitCloud) {
        saveLocalMeta(next, storageScopeUid);
        if (!user) {
          setSavedSessions(loadLocalSessionIndex(storageScopeUid));
          hasPendingCloudMetaRef.current = false;
          pendingMetaPatchRef.current = {};
        }
        syncChannelRef.current?.postMessage({
          type: 'meta',
          sessionId: next.id,
          meta: next,
        });
        flushCloud(next, pendingMetaPatchRef.current);
      } else {
        localMetaDebounceRef.current = window.setTimeout(() => {
          localMetaDebounceRef.current = null;
          const latest = metaRef.current;
          saveLocalMeta(latest, storageScopeUid);
          if (!user) {
            setSavedSessions(loadLocalSessionIndex(storageScopeUid));
            hasPendingCloudMetaRef.current = false;
            pendingMetaPatchRef.current = {};
          }
          syncChannelRef.current?.postMessage({
            type: 'meta',
            sessionId: latest.id,
            meta: latest,
          });
        }, 420);

        if (isCloudConnected && user) {
          cloudMetaDebounceRef.current = window.setTimeout(() => {
            cloudMetaDebounceRef.current = null;
            flushCloud(metaRef.current, pendingMetaPatchRef.current);
          }, 900);
        }
      }
    },
    [isInspectingSubAdmin, isCloudConnected, user, storageScopeUid, showToast, t.toastCloudSaveError]
  );

  const autoClosedCheckInKeyRef = useRef<string>('');
  const autoClosedViewListKeyRef = useRef<string>('');

  const handleTogglePublicCheckIn = useCallback(
    (enabled: boolean) => {
      const nextViewList = meta.allowParticipantViewList ?? true;
      const isReopeningFromExpired =
        enabled &&
        meta.checkInCloseAtMs !== undefined &&
        meta.checkInCloseAtMs > 0 &&
        Date.now() > meta.checkInCloseAtMs;
      const patch: Partial<SessionMeta> = isReopeningFromExpired
        ? { isPublicCheckIn: true, checkInCloseAtMs: 0 }
        : { isPublicCheckIn: enabled };
      if (enabled) autoClosedCheckInKeyRef.current = '';
      handleMetaChange(patch, true);
      if (isCloudConnected && user) {
        void syncPublicEntriesAccessFlags(
          sessionId,
          meta.ownerId || user.uid,
          enabled,
          nextViewList
        );
      }
      showToast(enabled ? t.toastLinkAccessOn : t.toastLinkAccessOff, enabled ? 'success' : 'info');
    },
    [
      meta.allowParticipantViewList,
      meta.checkInCloseAtMs,
      meta.ownerId,
      handleMetaChange,
      isCloudConnected,
      user,
      sessionId,
      showToast,
      t.toastLinkAccessOn,
      t.toastLinkAccessOff,
    ]
  );

  const handleToggleParticipantViewList = useCallback(
    (enabled: boolean) => {
      const nextPublic = meta.isPublicCheckIn;
      const isReopeningFromExpired =
        enabled &&
        meta.viewListCloseAtMs !== undefined &&
        meta.viewListCloseAtMs > 0 &&
        Date.now() > meta.viewListCloseAtMs;
      const patch: Partial<SessionMeta> = isReopeningFromExpired
        ? { allowParticipantViewList: true, viewListCloseAtMs: 0 }
        : { allowParticipantViewList: enabled };
      if (enabled) autoClosedViewListKeyRef.current = '';
      handleMetaChange(patch, true);
      if (isCloudConnected && user) {
        void syncPublicEntriesAccessFlags(
          sessionId,
          meta.ownerId || user.uid,
          nextPublic,
          enabled
        );
      }
      showToast(enabled ? t.toastViewListOn : t.toastViewListOff, enabled ? 'success' : 'info');
    },
    [
      meta.isPublicCheckIn,
      meta.viewListCloseAtMs,
      meta.ownerId,
      handleMetaChange,
      isCloudConnected,
      user,
      sessionId,
      showToast,
      t.toastViewListOn,
      t.toastViewListOff,
    ]
  );

  const hasAnySchedule = Boolean(
    (meta.checkInOpenAtMs && meta.checkInOpenAtMs > 0) ||
      (meta.checkInCloseAtMs && meta.checkInCloseAtMs > 0) ||
      (meta.viewListOpenAtMs && meta.viewListOpenAtMs > 0) ||
      (meta.viewListCloseAtMs && meta.viewListCloseAtMs > 0)
  );
  const nowMs = useNowTick(hasAnySchedule);

  const checkInStatus = useMemo(
    () =>
      evaluateAccessSchedule({
        enabled: meta.isPublicCheckIn !== false,
        openAtMs: meta.checkInOpenAtMs,
        closeAtMs: meta.checkInCloseAtMs,
        nowMs,
      }),
    [meta.isPublicCheckIn, meta.checkInOpenAtMs, meta.checkInCloseAtMs, nowMs]
  );

  const viewListStatus = useMemo(
    () =>
      evaluateAccessSchedule({
        enabled: meta.allowParticipantViewList !== false,
        openAtMs: meta.viewListOpenAtMs,
        closeAtMs: meta.viewListCloseAtMs,
        nowMs,
      }),
    [meta.allowParticipantViewList, meta.viewListOpenAtMs, meta.viewListCloseAtMs, nowMs]
  );

  // When a scheduled closing time expires while Admin is online, persist isPublicCheckIn/allowParticipantViewList = false
  // to Firestore so ALL guest links (including older cached/static builds) immediately close.
  useEffect(() => {
    if (isParticipantMode || isInspectingSubAdmin || !canViewFullDashboard || !user || !isCloudConnected) {
      return;
    }
    if (checkInStatus.phase === 'after_close' && meta.isPublicCheckIn === true) {
      const guardKey = `${sessionId}_${checkInStatus.closeAtMs}`;
      if (autoClosedCheckInKeyRef.current !== guardKey) {
        autoClosedCheckInKeyRef.current = guardKey;
        handleMetaChange({ isPublicCheckIn: false }, true);
        void syncPublicEntriesAccessFlags(
          sessionId,
          meta.ownerId || user.uid,
          false,
          meta.allowParticipantViewList ?? true
        );
      }
    }
    if (viewListStatus.phase === 'after_close' && meta.allowParticipantViewList !== false) {
      const guardKey = `${sessionId}_${viewListStatus.closeAtMs}`;
      if (autoClosedViewListKeyRef.current !== guardKey) {
        autoClosedViewListKeyRef.current = guardKey;
        handleMetaChange({ allowParticipantViewList: false }, true);
        void syncPublicEntriesAccessFlags(
          sessionId,
          meta.ownerId || user.uid,
          meta.isPublicCheckIn === true,
          false
        );
      }
    }
  }, [
    isParticipantMode,
    isInspectingSubAdmin,
    canViewFullDashboard,
    user,
    isCloudConnected,
    sessionId,
    checkInStatus.phase,
    checkInStatus.closeAtMs,
    viewListStatus.phase,
    viewListStatus.closeAtMs,
    meta.isPublicCheckIn,
    meta.allowParticipantViewList,
    meta.ownerId,
    handleMetaChange,
  ]);

  const handleSaveSchedule = useCallback(
    (target: ScheduleTarget, openAtMs: number, closeAtMs: number) => {
      if (isInspectingSubAdmin) return;
      const isClear = openAtMs === 0 && closeAtMs === 0;
      const isFutureOrOpen = closeAtMs === 0 || closeAtMs > Date.now();
      if (target === 'checkIn') {
        autoClosedCheckInKeyRef.current = '';
        const nextPublic = isFutureOrOpen ? true : false;
        handleMetaChange(
          { checkInOpenAtMs: openAtMs, checkInCloseAtMs: closeAtMs, isPublicCheckIn: nextPublic },
          true
        );
        if (isCloudConnected && user) {
          void syncPublicEntriesAccessFlags(
            sessionId,
            meta.ownerId || user.uid,
            nextPublic,
            meta.allowParticipantViewList ?? true
          );
        }
      } else {
        autoClosedViewListKeyRef.current = '';
        const nextView = isFutureOrOpen ? true : false;
        handleMetaChange(
          {
            viewListOpenAtMs: openAtMs,
            viewListCloseAtMs: closeAtMs,
            allowParticipantViewList: nextView,
          },
          true
        );
        if (isCloudConnected && user) {
          void syncPublicEntriesAccessFlags(
            sessionId,
            meta.ownerId || user.uid,
            meta.isPublicCheckIn === true,
            nextView
          );
        }
      }
      showToast(
        isClear ? t.scheduleClearedToast : t.scheduleSavedToast,
        isClear ? 'info' : 'success'
      );
    },
    [
      isInspectingSubAdmin,
      isCloudConnected,
      user,
      sessionId,
      meta.ownerId,
      meta.allowParticipantViewList,
      meta.isPublicCheckIn,
      handleMetaChange,
      showToast,
      t.scheduleClearedToast,
      t.scheduleSavedToast,
    ]
  );

  const handleSubmitEntry = useCallback(
    async (input: {
      fullName: string;
      gender: Gender;
      role: string;
      phone: string;
      signature: string;
    }): Promise<boolean> => {
      if (isInspectingSubAdmin) return false;
      if (isParticipantMode && !checkInStatus.isOpen) {
        const msg =
          checkInStatus.phase === 'before_open'
            ? t.participantLinkWaitingTitle
            : checkInStatus.phase === 'after_close'
              ? t.participantLinkExpiredTitle
              : t.participantLinkClosedTitle;
        showToast(msg, 'error');
        return false;
      }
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
          await createCloudEntry(
            sessionId,
            newEntry,
            meta.isPublicCheckIn,
            meta.allowParticipantViewList ?? true
          );
        } catch (err) {
          console.error('Failed to save cloud entry:', err);
          showToast(t.toastCloudSaveError, 'error');
          return false;
        }
      }

      lastSubmittedEntryRef.current = { id: newEntry.id, fullName: newEntry.fullName.trim() };

      setEntries((prev) => {
        const next = dedupeEntriesById([...prev, newEntry]);
        saveLocalEntries(sessionId, next, storageScopeUid);
        syncChannelRef.current?.postMessage({
          type: 'entries',
          sessionId,
          entries: next,
        });
        return next;
      });

      return true;
    },
    [
      isParticipantMode,
      sessionId,
      meta.ownerId,
      meta.isPublicCheckIn,
      meta.allowParticipantViewList,
      user,
      isCloudConnected,
      storageScopeUid,
      showToast,
      checkInStatus.isOpen,
      checkInStatus.phase,
      t.toastCloudSaveError,
      t.participantLinkWaitingTitle,
      t.participantLinkExpiredTitle,
      t.participantLinkClosedTitle,
    ]
  );

  const handleSaveEditedEntry = useCallback(
    async (updated: AttendanceEntry) => {
      if (isInspectingSubAdmin) return;
      setEntries((prev) => {
        const next = dedupeEntriesById(
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        saveLocalEntries(sessionId, next, storageScopeUid);
        syncChannelRef.current?.postMessage({
          type: 'entries',
          sessionId,
          entries: next,
        });
        return next;
      });

      if (isCloudConnected && user) {
        try {
          await updateCloudEntry(
            sessionId,
            updated,
            meta.isPublicCheckIn,
            meta.allowParticipantViewList ?? true
          );
        } catch (err) {
          console.error('Failed to update entry in cloud:', err);
          showToast(t.toastCloudSaveError, 'error');
          return;
        }
      }
      showToast(t.toastEntryUpdated, 'success');
    },
    [
      isInspectingSubAdmin,
      sessionId,
      meta.isPublicCheckIn,
      meta.allowParticipantViewList,
      isCloudConnected,
      user,
      storageScopeUid,
      showToast,
      t.toastEntryUpdated,
      t.toastCloudSaveError,
    ]
  );

  const handleCreateCustomRole = useCallback(
    (rawRole: string): boolean => {
      const clean = rawRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
      if (!clean) return false;
      const alreadyExists = availableRoles.some(
        (r) => r.trim().toLowerCase() === clean.toLowerCase()
      );
      if (alreadyExists) {
        showToast(t.toastRoleExists, 'info');
        return false;
      }
      const next = [...customRoles, clean];
      setCustomRoles(next);
      saveLocalCustomRoles(next, storageScopeUid);
      showToast(t.toastRoleCreated, 'success');
      return true;
    },
    [availableRoles, customRoles, storageScopeUid, showToast, t.toastRoleExists, t.toastRoleCreated]
  );

  const handleRemoveCustomRole = useCallback(
    (roleToRemove: string) => {
      const targetNorm = roleToRemove.trim().toLowerCase();
      const next = customRoles.filter((r) => r.trim().toLowerCase() !== targetNorm);
      setCustomRoles(next);
      saveLocalCustomRoles(next, storageScopeUid);
      showToast(t.toastRoleRemoved, 'info');
    },
    [customRoles, storageScopeUid, showToast, t.toastRoleRemoved]
  );

  const handleChangeRoleSortConfig = useCallback(
    (nextConfig: RoleSortConfig, notifyMessage?: string) => {
      if (isInspectingSubAdmin) return;
      setRoleSortConfig(nextConfig);
      saveLocalRoleSortConfig(nextConfig, storageScopeUid);
      if (notifyMessage) {
        showToast(notifyMessage, 'success');
      }
    },
    [isInspectingSubAdmin, storageScopeUid, showToast]
  );

  const commitBatchRoleChanges = useCallback(
    async (
      updatedEntries: AttendanceEntry[],
      nextEntries: AttendanceEntry[],
      targetRole: string
    ) => {
      if (isInspectingSubAdmin) return;
      const cleanTarget = targetRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
      if (!cleanTarget || updatedEntries.length === 0) {
        showToast(t.toastNoRoleChanges, 'info');
        return;
      }
      setEntries(nextEntries);
      saveLocalEntries(sessionId, nextEntries, storageScopeUid);
      syncChannelRef.current?.postMessage({
        type: 'entries',
        sessionId,
        entries: nextEntries,
      });

      if (!customRoles.some((r) => r.trim().toLowerCase() === cleanTarget.toLowerCase())) {
        const nextCustom = [...customRoles, cleanTarget];
        setCustomRoles(nextCustom);
        saveLocalCustomRoles(nextCustom, storageScopeUid);
      }

      if (isCloudConnected && user) {
        try {
          await batchUpdateCloudEntriesRole(
            sessionId,
            updatedEntries,
            meta.isPublicCheckIn,
            meta.allowParticipantViewList ?? true
          );
        } catch (err) {
          console.error('Failed to batch update roles in cloud:', err);
          showToast(t.toastCloudSaveError, 'error');
          return;
        }
      }

      showToast(t.toastRoleMerged(updatedEntries.length, cleanTarget), 'success');
    },
    [
      isInspectingSubAdmin,
      sessionId,
      storageScopeUid,
      customRoles,
      isCloudConnected,
      user,
      meta.isPublicCheckIn,
      meta.allowParticipantViewList,
      showToast,
      t,
    ]
  );

  const handleMergeRoles = useCallback(
    async (sourceRoles: string[], targetRole: string) => {
      const { nextEntries, updatedEntries } = mergeRolesInEntries(entries, sourceRoles, targetRole);
      await commitBatchRoleChanges(updatedEntries, nextEntries, targetRole);
    },
    [entries, commitBatchRoleChanges]
  );

  const handleReassignEntriesRole = useCallback(
    async (entryIds: string[], targetRole: string) => {
      const { nextEntries, updatedEntries } = reassignEntriesRole(entries, entryIds, targetRole);
      await commitBatchRoleChanges(updatedEntries, nextEntries, targetRole);
    },
    [entries, commitBatchRoleChanges]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!confirmState || isInspectingSubAdmin) return;
    if (confirmState.mode === 'session_permanent') {
      const targetId = confirmState.session.id;
      const nextList = permanentlyDeleteLocalSession(targetId, storageScopeUid);
      setSavedSessions(nextList);
      if (isCloudConnected && user) {
        try {
          await deleteCloudSessionPermanently(targetId);
        } catch (err) {
          console.error('Failed to permanently delete session in cloud:', err);
          showToast(t.toastCloudSaveError, 'error');
        }
      }
      showToast(t.toastSessionDeletedForever, 'success');
      setConfirmState(null);
      return;
    }
    if (confirmState.mode === 'all') {
      const toDelete = [...entries];
      setEntries([]);
      saveLocalEntries(sessionId, [], storageScopeUid);
      syncChannelRef.current?.postMessage({
        type: 'entries',
        sessionId,
        entries: [],
      });
      if (isCloudConnected && user) {
        try {
          await Promise.all(toDelete.map((item) => deleteCloudEntry(sessionId, item.id)));
          await pruneOrphanPublicEntries(sessionId, user.uid, []);
        } catch (err) {
          console.error('Failed to delete all entries in cloud:', err);
          showToast(t.toastCloudSaveError, 'error');
        }
      }
      showToast(t.toastAllDeleted, 'success');
    } else {
      const targetId = confirmState.entry.id;
      const nextEntries = entries.filter((item) => item.id !== targetId);
      setEntries(nextEntries);
      saveLocalEntries(sessionId, nextEntries, storageScopeUid);
      syncChannelRef.current?.postMessage({
        type: 'entries',
        sessionId,
        entries: nextEntries,
      });
      if (isCloudConnected && user) {
        try {
          await deleteCloudEntry(sessionId, targetId);
          await pruneOrphanPublicEntries(
            sessionId,
            user.uid,
            nextEntries.map((item) => item.id)
          );
        } catch (err) {
          console.error('Failed to delete entry in cloud:', err);
          showToast(t.toastCloudSaveError, 'error');
        }
      }
      showToast(t.toastSingleDeleted, 'success');
    }
    setConfirmState(null);
  }, [
    confirmState,
    isInspectingSubAdmin,
    entries,
    sessionId,
    isCloudConnected,
    user,
    storageScopeUid,
    showToast,
    t.toastAllDeleted,
    t.toastSingleDeleted,
    t.toastSessionDeletedForever,
    t.toastCloudSaveError,
  ]);

  const handleAddPhoto = useCallback(
    async (photo: AppendixPhoto) => {
      if (isInspectingSubAdmin) return;
      const photoWithOwner = {
        ...photo,
        ownerId: meta.ownerId || user?.uid || 'local',
      };
      setPhotos((prev) => {
        const next = [...prev, photoWithOwner];
        saveLocalPhotos(sessionId, next, storageScopeUid);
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
    [isInspectingSubAdmin, meta.ownerId, user, sessionId, isCloudConnected, storageScopeUid]
  );

  const handleUpdatePhotoCaption = useCallback(
    (photoId: string, caption: string) => {
      if (isInspectingSubAdmin) return;
      setPhotos((prev) => {
        const next = prev.map((p) => (p.id === photoId ? { ...p, caption } : p));
        saveLocalPhotos(sessionId, next, storageScopeUid);
        return next;
      });
      if (isCloudConnected && user) {
        void updateCloudPhotoCaption(sessionId, photoId, caption);
      }
    },
    [isInspectingSubAdmin, sessionId, isCloudConnected, user, storageScopeUid]
  );

  const handleRemovePhoto = useCallback(
    async (photoId: string) => {
      if (isInspectingSubAdmin) return;
      setPhotos((prev) => {
        const next = prev.filter((p) => p.id !== photoId);
        saveLocalPhotos(sessionId, next, storageScopeUid);
        return next;
      });
      if (isCloudConnected && user) {
        await deleteCloudPhoto(sessionId, photoId);
      }
      showToast(t.toastPhotoRemoved, 'info');
    },
    [isInspectingSubAdmin, sessionId, isCloudConnected, user, storageScopeUid, showToast, t.toastPhotoRemoved]
  );

  const handleSwitchSession = useCallback(
    (nextSessionId: string) => {
      setSessionId(nextSessionId);
      if (user && user.emailVerified) {
        saveLastActiveSessionForUser(user.uid, nextSessionId);
      }
      const localMeta =
        loadLocalMeta(nextSessionId, storageScopeUid) ||
        createDefaultSessionMeta(nextSessionId, storageScopeUid);
      if (localMetaDebounceRef.current) {
        window.clearTimeout(localMetaDebounceRef.current);
        localMetaDebounceRef.current = null;
      }
      if (cloudMetaDebounceRef.current) {
        window.clearTimeout(cloudMetaDebounceRef.current);
        cloudMetaDebounceRef.current = null;
      }
      pendingMetaPatchRef.current = {};
      hasPendingCloudMetaRef.current = false;
      cloudReadySessionIdRef.current = '';
      lastLocalMetaEditAtRef.current = 0;
      metaRef.current = localMeta;
      setMeta(localMeta);
      setEntries(loadLocalEntries(nextSessionId, storageScopeUid));
      setPhotos(loadLocalPhotos(nextSessionId, storageScopeUid));
      try {
        setEnteredViaParticipantLink(
          sessionStorage.getItem(`qr_participant_${nextSessionId}`) === '1'
        );
        const url = new URL(window.location.href);
        url.searchParams.set('session', nextSessionId);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // Ignore history errors
      }
    },
    [user, storageScopeUid]
  );

  const handleCreateNewRoom = useCallback(() => {
    const newId = generateSessionId();
    const ownerUid = user?.uid || 'guest';
    const freshMeta = createDefaultSessionMeta(newId, ownerUid);
    saveLocalMeta(freshMeta, storageScopeUid);
    if (user && user.emailVerified) {
      saveLastActiveSessionForUser(user.uid, newId);
    }
    setSavedSessions(loadLocalSessionIndex(storageScopeUid));
    setEnteredViaParticipantLink(false);
    handleSwitchSession(newId);
    showToast(`${t.toastNewRoom} ${newId}`, 'success');
  }, [user, storageScopeUid, handleSwitchSession, showToast, t.toastNewRoom]);

  const handleDuplicateSession = useCallback(
    async (
      target: SessionListItem,
      options: { title: string; includeEntries: boolean; includePhotos: boolean }
    ) => {
      const newId = generateSessionId();
      const ownerUid = user?.uid || 'guest';
      const isCurrent = target.id === sessionId;
      const fallbackMeta = isCurrent
        ? metaRef.current
        : loadLocalMeta(target.id, storageScopeUid) ||
          createDefaultSessionMeta(target.id, ownerUid);
      const fallbackEntries = options.includeEntries
        ? isCurrent
          ? entries
          : loadLocalEntries(target.id, storageScopeUid)
        : [];
      const fallbackPhotos = options.includePhotos
        ? isCurrent
          ? photos
          : loadLocalPhotos(target.id, storageScopeUid)
        : [];

      try {
        let finalMeta: SessionMeta;
        let finalEntries: AttendanceEntry[];
        let finalPhotos: AppendixPhoto[];

        if (isCloudConnected && user && isEmailVerified) {
          const dupResult = await duplicateCloudSession({
            sourceSessionId: target.id,
            newSessionId: newId,
            user,
            fallbackMeta,
            fallbackEntries,
            fallbackPhotos,
            title: options.title,
            copySuffix: t.duplicateCopySuffix,
            includeEntries: options.includeEntries,
            includePhotos: options.includePhotos,
          });
          finalMeta = dupResult.meta;
          finalEntries = dupResult.entries;
          finalPhotos = dupResult.photos;
        } else {
          const nowMs = Date.now();
          finalMeta = buildDuplicatedSessionMeta(fallbackMeta, newId, ownerUid, {
            title: options.title,
            copySuffix: t.duplicateCopySuffix,
            nowMs,
          });
          finalEntries = options.includeEntries
            ? buildDuplicatedEntries(fallbackEntries, newId, ownerUid, ownerUid, { nowMs })
            : [];
          finalPhotos = options.includePhotos
            ? buildDuplicatedPhotos(fallbackPhotos, newId, ownerUid, { nowMs })
            : [];
        }

        // Persist duplicated local data including any custom/periodic report template state
        saveLocalMeta(finalMeta, storageScopeUid);
        saveLocalEntries(newId, finalEntries, storageScopeUid);
        saveLocalPhotos(newId, finalPhotos, storageScopeUid);
        try {
          const sourceTplState = loadLocalSessionTemplateState(
            target.id,
            storageScopeUid,
            fallbackMeta
          );
          saveLocalSessionTemplateState(newId, sourceTplState, storageScopeUid);
        } catch {
          // Ignore template state copy errors
        }

        if (user && isEmailVerified) {
          saveLastActiveSessionForUser(user.uid, newId);
        }
        setSavedSessions((prev) => {
          const nextLocal = loadLocalSessionIndex(storageScopeUid);
          const merged = new Map<string, SessionListItem>();
          for (const item of [...prev, ...nextLocal]) {
            merged.set(item.id, item);
          }
          merged.set(newId, {
            id: newId,
            title: finalMeta.title,
            date: finalMeta.date,
            updatedAtMs: finalMeta.updatedAtMs,
            isDeleted: false,
          });
          return Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        });
        setEnteredViaParticipantLink(false);
        handleSwitchSession(newId);
        showToast(`${t.toastSessionDuplicated} (${finalMeta.title})`, 'success');
      } catch (err) {
        console.error('Failed to duplicate session:', err);
        showToast(t.toastSessionDuplicateError, 'error');
        throw err;
      }
    },
    [
      user,
      isEmailVerified,
      isCloudConnected,
      sessionId,
      entries,
      photos,
      storageScopeUid,
      handleSwitchSession,
      showToast,
      t.duplicateCopySuffix,
      t.toastSessionDuplicated,
      t.toastSessionDuplicateError,
    ]
  );

  const handleSoftDeleteSession = useCallback(
    async (target: SessionListItem) => {
      const nextList = softDeleteLocalSession(target.id, storageScopeUid);
      setSavedSessions(nextList);
      if (isCloudConnected && user) {
        await setCloudSessionDeleted(target.id, true);
      }
      if (target.id === sessionId) {
        const nextActive = nextList.find((s) => !s.isDeleted && s.id !== target.id);
        if (nextActive) {
          handleSwitchSession(nextActive.id);
        } else {
          const newId = generateSessionId();
          const freshMeta = createDefaultSessionMeta(newId, user?.uid || 'guest');
          saveLocalMeta(freshMeta, storageScopeUid);
          setSavedSessions(loadLocalSessionIndex(storageScopeUid));
          handleSwitchSession(newId);
        }
      }
      showToast(t.toastSessionMovedToTrash, 'info');
    },
    [
      isCloudConnected,
      user,
      storageScopeUid,
      sessionId,
      handleSwitchSession,
      showToast,
      t.toastSessionMovedToTrash,
    ]
  );

  const handleRestoreSession = useCallback(
    async (target: SessionListItem) => {
      const nextList = restoreLocalSession(target.id, storageScopeUid);
      setSavedSessions(nextList);
      if (isCloudConnected && user) {
        await setCloudSessionDeleted(target.id, false);
      }
      showToast(t.toastSessionRestored, 'success');
    },
    [isCloudConnected, user, storageScopeUid, showToast, t.toastSessionRestored]
  );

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

  const handleCheckParticipantName = useCallback(
    (submittedFullName: string) => {
      if (meta.allowParticipantViewList === false) {
        showToast(t.participantListClosedTitle, 'info');
        return;
      }
      const cleanName = submittedFullName.trim();
      const lastEntry = lastSubmittedEntryRef.current;
      const exactId =
        lastEntry && lastEntry.fullName.toLowerCase() === cleanName.toLowerCase()
          ? lastEntry.id
          : '';
      setHighlightedParticipantId(exactId);
      setHighlightedParticipantName(cleanName);
      setHighlightNonce((prev) => prev + 1);
      setEnteredViaParticipantLink(true);
      handleToggleParticipantMode(false);
    },
    [
      meta.allowParticipantViewList,
      showToast,
      t.participantListClosedTitle,
      handleToggleParticipantMode,
    ]
  );

  const handleInspectSubAdmin = useCallback((admin: AdminAccount) => {
    setIsParticipantMode(false);
    setInspectedAdmin(admin);
    setInspectedSessionId(null);
    setInspectedMeta(null);
    setInspectedEntries([]);
    setInspectedPhotos([]);
    setInspectedSessions([]);
  }, []);

  const handleExitInspectSubAdmin = useCallback(() => {
    setInspectedAdmin(null);
    setInspectedSessionId(null);
    setInspectedMeta(null);
    setInspectedEntries([]);
    setInspectedPhotos([]);
    setInspectedSessions([]);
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
        if (!outcome.user.emailVerified) {
          await refreshFirebaseUser(outcome.user);
        } else {
          setIsEmailVerified(true);
          setAuthRefreshNonce((n) => n + 1);
        }
        setUnauthorizedDomain(null);
        showToast(`${t.toastSignedIn} ${outcome.user.email || ''}`, 'success');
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

  const handleRecheckAuthStatus = async () => {
    if (!user) return;
    setIsCheckingAuth(true);
    try {
      const verified = await refreshFirebaseUser(user);
      if (verified) {
        showToast(`${t.toastSignedIn} ${auth.currentUser?.email || user.email || ''}`, 'success');
      } else {
        showToast(t.toastAuthStillUnverified, 'error');
      }
    } finally {
      setIsCheckingAuth(false);
    }
  };

  const handleRetryWorkspaceLoad = () => {
    if (!user || !isEmailVerified) return;
    setLoadingSession(true);
    setSessionRetryNonce((n) => n + 1);
  };

  const handleGoogleSignOut = async () => {
    autoReloadedUidRef.current = null;
    await signOutFirebase();
    showToast(t.toastSignedOut, 'info');
  };

  const handleSubmitAdminRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) return;
    setIsSubmittingRequest(true);
    try {
      await submitAdminAccessRequest(user, reqOrganization, reqNote);
      showToast(t.adminRequestSubmittedToast, 'success');
    } catch {
      showToast(t.adminRequestErrorToast, 'error');
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleApproveAdminReq = async (req: AdminAccessRequest) => {
    if (!user) return;
    await approveAdminRequest(user, req);
    showToast(t.adminApprovedToast, 'success');
  };

  const handleRejectAdminReq = async (req: AdminAccessRequest) => {
    if (!user) return;
    await rejectAdminRequest(user, req);
    showToast(t.adminRejectedToast, 'info');
  };

  const handleRevokeAdminAcc = async (admin: AdminAccount) => {
    if (!user) return;
    await revokeAdminAccount(user, admin);
    if (inspectedAdmin?.uid === admin.uid) {
      handleExitInspectSubAdmin();
    }
    showToast(t.adminRevokedToast, 'info');
  };

  const handleOpenPreviewBeforeDownload = (
    format: 'word' | 'excel' | 'pdf' | null,
    scope: ExportScope = 'both'
  ) => {
    const emptyMsg =
      format === 'excel'
        ? t.toastNoDataExcel
        : format === 'pdf'
          ? t.toastNoDataPdf
          : t.toastNoDataWord;
    if (scope === 'attendance' && format && activeEntries.length === 0) {
      showToast(emptyMsg, 'error');
      return;
    }
    if (
      scope !== 'attendance' &&
      format !== null &&
      activeEntries.length === 0 &&
      !hasStructuredReportContent(activeMeta) &&
      !hasNonStandardTemplateContent(templateState, customReportTemplates) &&
      activePhotos.length === 0
    ) {
      showToast(emptyMsg, 'error');
      return;
    }
    setPreviewScope(scope);
    setPreviewIntendedFormat(format);
    setReportPreviewOpen(true);
  };

  const handleExportExcel = async (
    exportLang: AppLanguage = language,
    exportScope: ExportScope = previewScope,
    customFileName?: string
  ) => {
    if (exportScope === 'attendance' && activeEntries.length === 0) {
      showToast(t.toastNoDataExcel, 'error');
      return;
    }
    if (
      exportScope !== 'attendance' &&
      activeEntries.length === 0 &&
      !hasStructuredReportContent(activeMeta) &&
      activePhotos.length === 0
    ) {
      showToast(t.toastNoDataExcel, 'error');
      return;
    }
    try {
      await exportAttendanceToExcel({
        meta: activeMeta,
        entries: activeEntries,
        photos: activePhotos,
        language: exportLang,
        scope: exportScope,
        customFileName,
        roleSortConfig,
      });
      showToast(t.toastExcelSuccess, 'success');
    } catch (err) {
      console.error('Excel export error:', err);
      showToast(t.toastExcelError, 'error');
    }
  };

  const handleExportWord = (
    exportLang: AppLanguage = language,
    exportScope: ExportScope = previewScope,
    customFileName?: string
  ) => {
    if (exportScope === 'attendance' && activeEntries.length === 0) {
      showToast(t.toastNoDataWord, 'error');
      return;
    }
    if (
      exportScope !== 'attendance' &&
      activeEntries.length === 0 &&
      !hasStructuredReportContent(activeMeta) &&
      !hasNonStandardTemplateContent(templateState, customReportTemplates) &&
      activePhotos.length === 0
    ) {
      showToast(t.toastNoDataWord, 'error');
      return;
    }
    exportAttendanceToWord({
      meta: activeMeta,
      entries: activeEntries,
      photos: activePhotos,
      language: exportLang,
      scope: exportScope,
      customFileName,
      roleSortConfig,
      templateState,
      customTemplates: customReportTemplates,
    });
    showToast(
      exportLang === 'en' ? t.toastWordDownloadingEn : t.toastWordDownloadingKm,
      'success'
    );
  };

  const handleExportPdf = async (
    element: HTMLElement | null,
    exportLang: AppLanguage = language,
    exportScope: ExportScope = previewScope,
    customFileName?: string,
    pdfOptions?: PdfExportOptions
  ) => {
    if (exportScope === 'attendance' && activeEntries.length === 0) {
      showToast(t.toastNoDataPdf, 'error');
      return;
    }
    if (
      exportScope !== 'attendance' &&
      activeEntries.length === 0 &&
      !hasStructuredReportContent(activeMeta) &&
      !hasNonStandardTemplateContent(templateState, customReportTemplates) &&
      activePhotos.length === 0
    ) {
      showToast(t.toastNoDataPdf, 'error');
      return;
    }
    if (!element) {
      showToast(t.toastPdfError, 'error');
      return;
    }
    try {
      await exportReportToPdf({
        element,
        meta: activeMeta,
        language: exportLang,
        scope: exportScope,
        customFileName,
        pdfOptions,
      });
      showToast(t.toastPdfSuccess, 'success');
    } catch (err) {
      console.error('PDF export error:', err);
      showToast(t.toastPdfError, 'error');
    }
  };

  const handleSeedDemo = async () => {
    const demoEntries = createSeedDemoEntries(sessionId, user?.uid || 'local');
    demoEntries.forEach((item) => knownRemoteSessionRef.current.ids.add(item.id));
    setEntries(demoEntries);
    saveLocalEntries(sessionId, demoEntries, storageScopeUid);
    if (isCloudConnected && user) {
      await Promise.all(
        demoEntries.map((item) =>
          createCloudEntry(
            sessionId,
            item,
            meta.isPublicCheckIn,
            meta.allowParticipantViewList ?? true
          )
        )
      );
    }
    showToast(t.toastDemoSeeded, 'success');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Brand Logo + Wordmark */}
          <a
            href={`?session=${sessionId}`}
            onClick={(e) => {
              e.preventDefault();
              handleToggleParticipantMode(false);
            }}
            className="inline-flex items-center gap-2 text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt=""
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg shrink-0"
            />
            <span>{t.brandTitle}</span>
          </a>

          {/* Zone 2: Concise single-line navigation links (visible to admin / organizer only) */}
          {!isParticipantMode && canViewFullDashboard && (
            <nav
              aria-label={t.navLabel}
              className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              <button
                type="button"
                onClick={() => handleToggleParticipantMode(false)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 text-indigo-700 font-semibold"
              >
                {t.navDashboard}
              </button>
              <button
                type="button"
                onClick={() => handleToggleParticipantMode(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                {t.navParticipantForm}
              </button>
              <button
                type="button"
                onClick={() => setSessionsOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                {t.navSessions}
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                {t.navQrLink}
              </button>
              {isSuperAdmin && (
                <button
                  type="button"
                  data-testid="nav-admin-approvals-btn"
                  onClick={() => setAdminApprovalsOpen(true)}
                  className="hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  <span>{t.navAdminApprovals}</span>
                  {pendingAdminRequestsCount > 0 && (
                    <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                      ({pendingAdminRequestsCount})
                    </span>
                  )}
                </button>
              )}
            </nav>
          )}

          {/* Zone 3: PWA Install + Language Switcher + Account Action */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <PWAInstallButton language={language} />
            <div
              role="group"
              aria-label={t.languageSwitcherLabel}
              data-testid="global-language-switcher"
              className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={language === 'km'}
                onClick={() => handleLanguageChange('km')}
                className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  language === 'km'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.khmerShort}
              </button>
              <button
                type="button"
                aria-pressed={language === 'en'}
                onClick={() => handleLanguageChange('en')}
                className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.englishShort}
              </button>
            </div>

            {isParticipantMode ? (
              <span className="hidden sm:inline text-xs font-medium text-emerald-700 whitespace-nowrap">
                {t.noSignInRequired}
              </span>
            ) : user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs font-medium text-slate-700 truncate max-w-[140px]">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.signOut}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="sm:hidden">{isSigningIn ? t.signingIn : t.signInShort}</span>
                <span className="hidden sm:inline">
                  {isSigningIn ? t.signingIn : t.signInGoogle}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-2 sm:px-6 lg:px-8 py-3 sm:py-5">
        {!isParticipantMode && unauthorizedDomain && (
          <div
            role="alert"
            className="mb-4 bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-xs sm:text-sm text-amber-950">
                <p className="font-semibold">
                  {t.unauthorizedDomainTitlePrefix}{' '}
                  <span className="font-mono">{unauthorizedDomain}</span>{' '}
                  {t.unauthorizedDomainTitleSuffix}
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  {t.unauthorizedDomainDescPrefix}{' '}
                  <span className="font-semibold">
                    Firebase Console → Authentication → Settings → Authorized domains
                  </span>{' '}
                  {t.unauthorizedDomainDescSuffix}
                </p>
                <div className="pt-0.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(unauthorizedDomain)
                        .then(() => showToast(`${t.copyDomainBtn} ${unauthorizedDomain}`, 'success'))
                        .catch(() => showToast(unauthorizedDomain, 'info'));
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-medium transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      {t.copyDomainBtn} {unauthorizedDomain}
                    </span>
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUnauthorizedDomain(null)}
              aria-label={t.closeNoticeAria}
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
                <span className="font-semibold text-indigo-700">{t.participantModeLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{sessionId}</span>
              </div>
              <button
                type="button"
                onClick={() => handleToggleParticipantMode(false)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 whitespace-nowrap"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>{t.backToDashboard}</span>
              </button>
            </div>

            {/* Event Header Card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="h-2 bg-indigo-600" />
              <div className="p-6 space-y-2">
                <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">
                  {meta.title || t.participantFormDefaultTitle}
                </h1>
                {meta.reportTitle.trim() &&
                  meta.reportTitle.trim() !== (meta.title || '').trim() && (
                    <p className="text-sm font-medium text-indigo-700">
                      {meta.reportTitle.trim()}
                    </p>
                  )}
                <p className="text-sm text-slate-600">{meta.date}</p>
                <p className="text-xs text-rose-600 pt-2 border-t border-slate-100">
                  {t.requiredFieldsNote}
                </p>
              </div>
            </div>

            {!checkInStatus.isOpen ? (
              <ScheduledAccessNotice
                kind="checkIn"
                status={checkInStatus}
                language={language}
                testId="participant-link-closed-card"
              >
                {canViewFullDashboard && !meta.isPublicCheckIn && (
                  <button
                    type="button"
                    onClick={() => handleTogglePublicCheckIn(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>{t.linkAccessLabel}</span>
                  </button>
                )}
                {(canViewFullDashboard || viewListStatus.isOpen) && (
                  <button
                    type="button"
                    onClick={() => handleToggleParticipantMode(false)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-lg transition-colors"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    <span>{t.backToDashboard}</span>
                  </button>
                )}
              </ScheduledAccessNotice>
            ) : (
              <div className="space-y-3">
                <ScheduledCountdownBanner status={checkInStatus} language={language} />
                <AttendanceForm
                  isParticipantMode
                  isCloudConnected={isCloudConnected}
                  allowVoiceFeedback
                  lockVoiceOn
                  language={language}
                  onSubmitEntry={handleSubmitEntry}
                  onCheckName={handleCheckParticipantName}
                  onNotify={showToast}
                />
              </div>
            )}
          </div>
        ) : !canViewFullDashboard && !enteredViaParticipantLink ? (
          <div className="max-w-lg mx-auto py-8 sm:py-14">
            {!authReady ||
            isCheckingAuth ||
            (user && isEmailVerified && (!adminStatusReady || (isAdminUser && loadingSession))) ? (
              <section
                data-testid="admin-signin-gate"
                className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs"
              >
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto border border-indigo-200">
                  <ShieldCheck className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <div className="w-7 h-7 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-sm font-medium text-slate-700">{t.adminGateChecking}</p>
                </div>
              </section>
            ) : user && !isEmailVerified ? (
              <section
                data-testid="admin-unverified-card"
                className="bg-white border border-amber-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs"
              >
                <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto border border-amber-200">
                  <AlertTriangle className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                    {t.adminUnverifiedTitle}
                  </h1>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {t.adminUnverifiedDesc}
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-left">
                  <div className="min-w-0">
                    <span className="text-slate-500">{t.adminRequestEmailLabel} </span>
                    <span className="font-mono font-semibold text-slate-800 break-all">
                      {user.email || user.displayName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignOut()}
                    className="text-slate-600 hover:text-slate-900 font-medium underline shrink-0"
                  >
                    {t.signOut}
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isCheckingAuth}
                    onClick={() => void handleRecheckAuthStatus()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${isCheckingAuth ? 'animate-spin' : ''}`} />
                    <span>{t.adminUnverifiedRecheckBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => void handleGoogleSignIn()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 text-sm font-semibold rounded-xl transition-colors"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{isSigningIn ? t.signingIn : t.adminUnverifiedSwitchBtn}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
                  {t.adminGateParticipantHint}
                </p>
              </section>
            ) : user && isEmailVerified && !isAdminUser ? (
              <section
                data-testid="admin-request-card"
                className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs"
              >
                <div className="text-center space-y-3">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto border ${
                      myAdminRequest?.status === 'pending'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : myAdminRequest?.status === 'rejected'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}
                  >
                    {myAdminRequest?.status === 'pending' ? (
                      <Clock className="w-7 h-7" />
                    ) : (
                      <ShieldCheck className="w-7 h-7" />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                      {myAdminRequest?.status === 'pending'
                        ? t.adminRequestPendingTitle
                        : myAdminRequest?.status === 'rejected'
                          ? t.adminRequestRejectedTitle
                          : t.adminRequestTitle}
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {myAdminRequest?.status === 'pending'
                        ? t.adminRequestPendingDesc
                        : myAdminRequest?.status === 'rejected'
                          ? t.adminRequestRejectedDesc
                          : t.adminRequestDesc}
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="text-slate-500">{t.adminRequestEmailLabel} </span>
                    <span className="font-mono font-semibold text-slate-800 break-all">
                      {user.email}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignOut()}
                    className="text-slate-600 hover:text-slate-900 font-medium underline shrink-0"
                  >
                    {t.signOut}
                  </button>
                </div>

                {myAdminRequest?.status === 'pending' ? (
                  <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-2 text-xs text-slate-700">
                    {myAdminRequest.organization && (
                      <p>
                        <span className="font-semibold text-slate-900">
                          {t.adminRequestOrgLabel}:{' '}
                        </span>
                        {myAdminRequest.organization}
                      </p>
                    )}
                    {myAdminRequest.note && (
                      <p>
                        <span className="font-semibold text-slate-900">
                          {t.adminRequestNoteLabel}:{' '}
                        </span>
                        {myAdminRequest.note}
                      </p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSubmitAdminRequest(e)} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="reqOrganization"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t.adminRequestOrgLabel}
                      </label>
                      <input
                        id="reqOrganization"
                        data-testid="admin-request-org-input"
                        type="text"
                        required
                        maxLength={200}
                        value={reqOrganization}
                        onChange={(e) => setReqOrganization(e.target.value)}
                        placeholder={t.adminRequestOrgPlaceholder}
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reqNote"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t.adminRequestNoteLabel}
                      </label>
                      <textarea
                        id="reqNote"
                        data-testid="admin-request-note-input"
                        rows={3}
                        maxLength={500}
                        value={reqNote}
                        onChange={(e) => setReqNote(e.target.value)}
                        placeholder={t.adminRequestNotePlaceholder}
                        className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>
                    <button
                      type="submit"
                      data-testid="submit-admin-request-btn"
                      disabled={isSubmittingRequest || !reqOrganization.trim()}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {isSubmittingRequest
                          ? t.adminRequestSubmitting
                          : myAdminRequest?.status === 'rejected'
                            ? t.adminRequestResubmitBtn
                            : t.adminRequestSubmitBtn}
                      </span>
                    </button>
                  </form>
                )}

                <p className="text-xs text-slate-500 text-center pt-2 border-t border-slate-100">
                  {t.adminGateParticipantHint}
                </p>
              </section>
            ) : user && isEmailVerified && isAdminUser ? (
              <section
                data-testid="admin-workspace-retry-card"
                className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs"
              >
                <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto border border-amber-200">
                  <AlertTriangle className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                    {t.adminWorkspaceRetryTitle}
                  </h1>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {t.adminWorkspaceRetryDesc}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleRetryWorkspaceLoad}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{t.adminWorkspaceRetryBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignOut()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t.signOut}</span>
                  </button>
                </div>
              </section>
            ) : (
              <section
                data-testid="admin-signin-gate"
                className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs"
              >
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto border border-indigo-200">
                  <ShieldCheck className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-xl font-bold text-slate-900">{t.adminGateTitle}</h1>
                  <p className="text-sm text-slate-600 leading-relaxed">{t.adminGateDesc}</p>
                </div>
                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="admin-gate-signin-btn"
                    disabled={isSigningIn}
                    onClick={() => void handleGoogleSignIn()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors shadow-xs"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{isSigningIn ? t.signingIn : t.adminGateSignInBtn}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
                  {t.adminGateParticipantHint}
                </p>
              </section>
            )}
          </div>
        ) : !canViewFullDashboard ? (
          <div className="max-w-5xl mx-auto space-y-4">
            {/* Participant Restricted Dashboard Header */}
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-indigo-700">{t.participantViewBadge}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{sessionId}</span>
                </div>
                <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                  {meta.title || t.defaultSessionTitle}
                </h1>
                {meta.reportTitle.trim() &&
                  meta.reportTitle.trim() !== (meta.title || '').trim() && (
                    <p className="text-xs font-medium text-indigo-700 truncate">
                      {meta.reportTitle.trim()}
                    </p>
                  )}
                {meta.date && <p className="text-xs text-slate-600">{meta.date}</p>}
              </div>

              <button
                type="button"
                disabled={!checkInStatus.isOpen}
                onClick={() => handleToggleParticipantMode(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {checkInStatus.phase === 'before_open' ? (
                  <Clock className="w-4 h-4" />
                ) : !checkInStatus.isOpen ? (
                  <Link2Off className="w-4 h-4" />
                ) : (
                  <UserCheck className="w-4 h-4" />
                )}
                <span>
                  {checkInStatus.phase === 'before_open'
                    ? t.scheduleWaitingOpen
                    : checkInStatus.phase === 'after_close'
                      ? t.scheduleClosedAfter
                      : !checkInStatus.isOpen
                        ? t.linkAccessClosed
                        : t.backToParticipantForm}
                </span>
              </button>
            </div>

            {!viewListStatus.isOpen ? (
              <ScheduledAccessNotice
                kind="viewList"
                status={viewListStatus}
                language={language}
                testId="participant-list-closed-card"
              />
            ) : (
              <div className="space-y-3">
                <ScheduledCountdownBanner status={viewListStatus} language={language} />
                <AttendanceTable
                  entries={entries}
                  loading={loadingSession}
                  readOnly
                  highlightEntryId={highlightedParticipantId}
                  highlightName={highlightedParticipantName}
                  highlightNonce={highlightNonce}
                  language={language}
                  customRoleMap={enRolesMap}
                  roleSortConfig={roleSortConfig}
                  onEdit={() => {}}
                  onDeleteSingle={() => {}}
                  onClearAll={() => {}}
                  onSeedDemo={() => {}}
                />
              </div>
            )}
          </div>
        ) : isInspectingSubAdmin && inspectedAdmin ? (
          <div className="space-y-4">
            {/* Super Admin Read-Only Sub-Admin Oversight Banner */}
            <div
              data-testid="super-admin-inspect-banner"
              className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Eye className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-indigo-950 truncate">
                    {t.adminInspectingLabel}{' '}
                    <span>{inspectedAdmin.displayName || inspectedAdmin.email}</span>
                  </p>
                  <p className="text-xs text-indigo-800 truncate">
                    {inspectedAdmin.email}
                    {inspectedAdmin.organization ? ` · ${inspectedAdmin.organization}` : ''}
                  </p>
                  <p className="text-[11px] font-medium text-indigo-700 mt-0.5">
                    {t.adminInspectingReadOnly}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="inspect-switch-room-btn"
                  onClick={() => setSessionsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>
                    {t.adminInspectRoomsBtn} ({inspectedSessions.filter((s) => !s.isDeleted).length})
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="exit-inspect-admin-btn"
                  onClick={handleExitInspectSubAdmin}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.adminExitInspectBtn}</span>
                </button>
              </div>
            </div>

            {!inspectedSessionId ? (
              <section className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">{t.adminInspectNoSessions}</p>
              </section>
            ) : (
              <>
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs text-slate-500 font-mono">
                      {t.meetingRoomLabel} {inspectedSessionId}
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                      {activeMeta.title || t.defaultSessionTitle}
                    </h2>
                    {activeMeta.date && (
                      <p className="text-xs text-slate-600">{activeMeta.date}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenPreviewBeforeDownload(null, 'both')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Printer className="w-4 h-4" />
                      <span>{t.previewA4Btn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenPreviewBeforeDownload('excel', 'both')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>{t.downloadExcelBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenPreviewBeforeDownload('word', 'both')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-4 h-4" />
                      <span>{t.downloadWordBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenPreviewBeforeDownload('pdf', 'both')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FileDown className="w-4 h-4" />
                      <span>{t.downloadPdfBtn}</span>
                    </button>
                  </div>
                </div>

                <AttendanceTable
                  entries={activeEntries}
                  loading={inspectedLoading}
                  readOnly
                  showPhone
                  language={language}
                  customRoleMap={activeEnRolesMap}
                  roleSortConfig={roleSortConfig}
                  onEdit={() => {}}
                  onDeleteSingle={() => {}}
                  onClearAll={() => {}}
                  onSeedDemo={() => {}}
                />
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Workspace Action Toolbar (Exports, QR, Sessions, Participant Preview) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  {t.meetingRoomLabel} <span className="font-mono">{sessionId}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{isCloudConnected ? t.cloudConnected : t.localSaved}</span>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
                {isSuperAdmin && (
                  <button
                    type="button"
                    data-testid="toolbar-admin-approvals-btn"
                    onClick={() => setAdminApprovalsOpen(true)}
                    className="lg:hidden inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.navAdminApprovals}</span>
                    {pendingAdminRequestsCount > 0 && (
                      <span className="font-mono font-semibold tabular-nums">
                        ({pendingAdminRequestsCount})
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSessionsOpen(true)}
                  className="lg:hidden inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.navSessions}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleParticipantMode(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <span className="truncate">{t.previewFormBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.qrLinkBtn}</span>
                </button>
                <button
                  type="button"
                  data-testid="topbar-social-post-btn"
                  onClick={() => setSocialPostOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-[#1877F2]/10 hover:bg-[#1877F2]/20 text-[#1877F2] border border-[#1877F2]/30 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  <Facebook className="w-4 h-4 shrink-0" />
                  <span className="truncate">{language === 'en' ? 'Facebook' : 'បង្ហោះ FB'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPreviewBeforeDownload(null, 'both')}
                  data-testid="topbar-preview-a4-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.previewA4Btn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPreviewBeforeDownload('excel', 'both')}
                  data-testid="topbar-download-excel-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.downloadExcelBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPreviewBeforeDownload('word', 'both')}
                  data-testid="topbar-download-word-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.downloadWordBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPreviewBeforeDownload('pdf', 'both')}
                  data-testid="topbar-download-pdf-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.downloadPdfBtn}</span>
                </button>
              </div>
            </div>

            {/* 3-Section Downloads (Mandatory A4 Preview First) & Admin Participant Access Strip */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* 3-Section Download Launcher */}
              <section
                aria-label={t.downloadsSectionLabel}
                className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-3.5"
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h2 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Printer className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{t.downloadsSectionLabel}</span>
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    data-testid="download-scope-attendance-btn"
                    onClick={() => handleOpenPreviewBeforeDownload(null, 'attendance')}
                    className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition-colors group"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 group-hover:text-indigo-700">
                      <ClipboardList className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>{t.scopeAttendance}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                      {t.scopeAttendanceDesc}
                    </p>
                  </button>

                  <button
                    type="button"
                    data-testid="download-scope-report-btn"
                    onClick={() => handleOpenPreviewBeforeDownload(null, 'report')}
                    className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition-colors group"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 group-hover:text-indigo-700">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>{t.scopeReport}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                      {t.scopeReportDesc}
                    </p>
                  </button>

                  <button
                    type="button"
                    data-testid="download-scope-both-btn"
                    onClick={() => handleOpenPreviewBeforeDownload(null, 'both')}
                    className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition-colors group"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 group-hover:text-indigo-700">
                      <Files className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{t.scopeBoth}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                      {t.scopeBothDesc}
                    </p>
                  </button>
                </div>
              </section>

              {/* Admin / Organizer Participant Link & List Access Switches + Schedules */}
              <AccessControlCard
                language={language}
                checkInEnabled={meta.isPublicCheckIn !== false}
                viewListEnabled={meta.allowParticipantViewList !== false}
                checkInStatus={checkInStatus}
                viewListStatus={viewListStatus}
                onToggleCheckIn={handleTogglePublicCheckIn}
                onToggleViewList={handleToggleParticipantViewList}
                onSaveSchedule={handleSaveSchedule}
              />
            </div>

            {/* Session Event Title & Date Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="eventTitle"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    {t.eventTitleLabel}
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
                      placeholder={t.eventTitlePlaceholder}
                      className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="eventDate"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    {t.eventDateLabel}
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
                      placeholder={t.eventDatePlaceholder}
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
                  allowVoiceFeedback
                  voiceAnnouncementMode="count"
                  currentCount={entries.length}
                  voiceEnabledExternal={adminVoiceEnabled}
                  onToggleVoiceExternal={handleToggleAdminVoice}
                  language={language}
                  availableRoles={availableRoles}
                  customRoleMap={enRolesMap}
                  onCreateRole={handleCreateCustomRole}
                  onSubmitEntry={handleSubmitEntry}
                  onNotify={showToast}
                />
              </div>

              <div className="lg:col-span-7">
                <AttendanceTable
                  entries={entries}
                  loading={loadingSession}
                  highlightEntryId={highlightedParticipantId}
                  highlightName={highlightedParticipantName}
                  highlightNonce={highlightNonce}
                  language={language}
                  customRoleMap={enRolesMap}
                  roleSortConfig={roleSortConfig}
                  onEdit={(entry) => setEditingEntry(entry)}
                  onDeleteSingle={(entry) => setConfirmState({ mode: 'single', entry })}
                  onClearAll={() => setConfirmState({ mode: 'all' })}
                  onSeedDemo={() => void handleSeedDemo()}
                  onOpenRoleManager={(initialRole) => {
                    setRoleManagerInitialRole(initialRole || null);
                    setRoleManagerOpen(true);
                  }}
                />
              </div>
            </div>

            {/* Organizer Signature & Official Report / Photo Appendix */}
            <OrganizerAndReportSection
              meta={meta}
              entries={entries}
              photos={photos}
              language={language}
              roleSortConfig={roleSortConfig}
              storageScopeUid={storageScopeUid}
              isCloudConnected={isCloudConnected}
              templateState={templateState}
              customTemplates={customReportTemplates}
              onTemplateStateChange={handleTemplateStateChange}
              onOpenTemplateBuilder={(editId) => {
                setEditingTemplateId(editId || null);
                setTemplateBuilderOpen(true);
              }}
              onOpenSocialPost={() => setSocialPostOpen(true)}
              onLanguageChange={handleLanguageChange}
              onMetaChange={handleMetaChange}
              onAddPhoto={handleAddPhoto}
              onUpdatePhotoCaption={handleUpdatePhotoCaption}
              onRemovePhoto={handleRemovePhoto}
              onOpenReportPreview={() => handleOpenPreviewBeforeDownload(null)}
              onNotify={showToast}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      <ReportPreviewModal
        open={reportPreviewOpen}
        meta={activeMeta}
        entries={activeEntries}
        photos={activePhotos}
        language={language}
        roleSortConfig={roleSortConfig}
        templateState={templateState}
        customTemplates={customReportTemplates}
        initialScope={previewScope}
        intendedFormat={previewIntendedFormat}
        onLanguageChange={handleLanguageChange}
        onClose={() => {
          setReportPreviewOpen(false);
          setPreviewIntendedFormat(null);
        }}
        onExportWord={handleExportWord}
        onExportExcel={(lang, scope, customFileName) =>
          void handleExportExcel(lang, scope, customFileName)
        }
        onExportPdf={(el, lang, scope, customFileName, pdfOptions) =>
          handleExportPdf(el, lang, scope, customFileName, pdfOptions)
        }
      />

      <QrShareModal
        open={qrOpen}
        sessionId={sessionId}
        eventTitle={meta.reportTitle.trim() || meta.title}
        eventDate={meta.date}
        defaultRoomName={meta.reportLocation.trim() || ''}
        shareUrl={shareUrl}
        isPublicCheckIn={meta.isPublicCheckIn}
        allowParticipantViewList={meta.allowParticipantViewList ?? true}
        checkInStatus={checkInStatus}
        viewListStatus={viewListStatus}
        language={language}
        onClose={() => setQrOpen(false)}
        onCreateNewRoom={handleCreateNewRoom}
        onPreviewParticipantMode={() => handleToggleParticipantMode(true)}
        onTogglePublicCheckIn={handleTogglePublicCheckIn}
        onToggleParticipantViewList={handleToggleParticipantViewList}
        onNotify={showToast}
      />

      <SocialPostModal
        open={socialPostOpen}
        meta={activeMeta}
        entries={activeEntries}
        photos={activePhotos}
        language={language}
        shareUrl={shareUrl}
        roleSortConfig={roleSortConfig}
        templateState={isInspectingSubAdmin ? undefined : templateState}
        customReportTemplates={customReportTemplates}
        onClose={() => setSocialPostOpen(false)}
        onNotify={showToast}
      />

      <SessionsDrawerModal
        open={sessionsOpen}
        currentSessionId={isInspectingSubAdmin ? inspectedSessionId || '' : sessionId}
        sessions={isInspectingSubAdmin ? inspectedSessions : savedSessions}
        language={language}
        readOnly={isInspectingSubAdmin}
        subtitleOverride={isInspectingSubAdmin ? t.adminInspectingRoomsSubtitle : undefined}
        onSelectSession={(nextId) => {
          if (isInspectingSubAdmin) {
            setInspectedSessionId(nextId);
            return;
          }
          handleSwitchSession(nextId);
        }}
        onCreateNewSession={handleCreateNewRoom}
        onDuplicateSession={handleDuplicateSession}
        onSoftDeleteSession={(item) => void handleSoftDeleteSession(item)}
        onRestoreSession={(item) => void handleRestoreSession(item)}
        onPermanentDeleteSession={(item) =>
          setConfirmState({ mode: 'session_permanent', session: item })
        }
        onClose={() => setSessionsOpen(false)}
      />

      <EditEntryModal
        entry={editingEntry}
        language={language}
        availableRoles={availableRoles}
        customRoleMap={enRolesMap}
        onCreateRole={handleCreateCustomRole}
        onClose={() => setEditingEntry(null)}
        onSave={handleSaveEditedEntry}
        onNotify={showToast}
      />

      {canViewFullDashboard && !isParticipantMode && (
        <RoleManagerModal
          open={roleManagerOpen}
          entries={entries}
          customRoles={customRoles}
          roleSortConfig={roleSortConfig}
          initialSourceRole={roleManagerInitialRole}
          language={language}
          customRoleMap={enRolesMap}
          onMergeRoles={handleMergeRoles}
          onReassignEntries={handleReassignEntriesRole}
          onCreateRole={handleCreateCustomRole}
          onRemoveCustomRole={handleRemoveCustomRole}
          onChangeRoleSortConfig={handleChangeRoleSortConfig}
          onClose={() => {
            setRoleManagerOpen(false);
            setRoleManagerInitialRole(null);
          }}
        />
      )}

      <ReportTemplateBuilderModal
        open={templateBuilderOpen}
        language={language}
        templates={customReportTemplates}
        initialEditTemplateId={editingTemplateId}
        onClose={() => {
          setTemplateBuilderOpen(false);
          setEditingTemplateId(null);
        }}
        onSaveTemplate={handleSaveCustomTemplate}
        onDeleteTemplate={handleDeleteCustomTemplate}
        onSelectTemplate={(tplId) =>
          handleTemplateStateChange({ ...templateState, activeTemplateId: tplId })
        }
        onNotify={showToast}
      />

      {isSuperAdmin && (
        <AdminRequestsModal
          open={adminApprovalsOpen}
          language={language}
          superAdminEmail={user?.email || ''}
          requests={allAdminRequests}
          admins={allApprovedAdmins}
          onApprove={handleApproveAdminReq}
          onReject={handleRejectAdminReq}
          onRevoke={handleRevokeAdminAcc}
          onInspectAdmin={handleInspectSubAdmin}
          onClose={() => setAdminApprovalsOpen(false)}
        />
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        language={language}
        title={
          confirmState?.mode === 'all'
            ? t.confirmDeleteAllTitle
            : confirmState?.mode === 'session_permanent'
              ? t.confirmPermDeleteSessionTitle
              : t.confirmDeleteSingleTitle
        }
        description={
          confirmState?.mode === 'all'
            ? t.confirmDeleteAllDesc
            : confirmState?.mode === 'session_permanent'
              ? `${t.confirmPermDeleteSessionDescPrefix}${confirmState.session.title || confirmState.session.id}${t.confirmPermDeleteSessionDescSuffix}`
              : `${t.confirmDeleteSingleDescPrefix}${confirmState?.mode === 'single' ? confirmState.entry.fullName : ''}${t.confirmDeleteSingleDescSuffix}`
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
