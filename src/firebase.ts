import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { classifyGoogleAuthError, type GoogleAuthErrorKind } from './utils/authHelpers';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
    ignoreUndefinedProperties: true,
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const probe = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
  };

  try {
    await probe();
    return true;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    const isTransientOffline =
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      msg.includes('the client is offline') ||
      msg.includes('could not reach cloud firestore');

    if (isTransientOffline) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
      try {
        await probe();
        return true;
      } catch (retryError) {
        const retryCode = (retryError as { code?: string } | null)?.code;
        const retryMsg =
          retryError instanceof Error ? retryError.message.toLowerCase() : String(retryError).toLowerCase();
        if (retryMsg.includes('the client is offline') && retryCode !== 'unavailable') {
          console.error('Please check your Firebase configuration (client is offline).');
          return false;
        }
        return retryCode !== 'unavailable' && retryCode !== 'deadline-exceeded';
      }
    }
    // Any server response (including permission-denied on test/connection) confirms connectivity
    return true;
  }
}

let activePopupPromise: Promise<User | null> | null = null;

export interface GoogleSignInOutcome {
  user: User | null;
  errorMessage?: string;
  errorKind?: GoogleAuthErrorKind;
  unauthorizedDomain?: string;
  redirectStarted?: boolean;
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export async function consumeGoogleRedirectResult(): Promise<GoogleSignInOutcome> {
  try {
    const result = await getRedirectResult(auth);
    return { user: result?.user || null };
  } catch (error: unknown) {
    const classified = classifyGoogleAuthError(
      error,
      typeof window !== 'undefined' ? window.location.hostname : '',
      isRunningInIframe()
    );
    return {
      user: null,
      errorKind: classified.kind,
      errorMessage: classified.userMessage,
      unauthorizedDomain: classified.unauthorizedDomain,
    };
  }
}

export async function signInWithGoogleSafe(): Promise<GoogleSignInOutcome> {
  if (activePopupPromise) {
    try {
      const existingUser = await activePopupPromise;
      return { user: existingUser };
    } catch {
      return { user: null };
    }
  }

  const provider = buildGoogleProvider();

  const runSignIn = async (): Promise<User | null> => {
    const credential = await signInWithPopup(auth, provider);
    return credential.user;
  };

  activePopupPromise = runSignIn();

  try {
    const user = await activePopupPromise;
    return { user };
  } catch (error: unknown) {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    const inIframe = isRunningInIframe();
    const classified = classifyGoogleAuthError(error, hostname, inIframe);

    if (classified.shouldFallbackToRedirect) {
      try {
        await signInWithRedirect(auth, provider);
        return { user: null, redirectStarted: true };
      } catch (redirectError: unknown) {
        const redirectClassified = classifyGoogleAuthError(redirectError, hostname, inIframe);
        return {
          user: null,
          errorKind: redirectClassified.kind,
          errorMessage: redirectClassified.userMessage,
          unauthorizedDomain: redirectClassified.unauthorizedDomain,
        };
      }
    }

    return {
      user: null,
      errorKind: classified.kind,
      errorMessage: classified.userMessage,
      unauthorizedDomain: classified.unauthorizedDomain,
    };
  } finally {
    activePopupPromise = null;
  }
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}
