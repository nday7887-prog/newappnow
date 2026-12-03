import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    // Any server response (including permission-denied on test/connection) confirms connectivity
    return true;
  }
}

let activePopupPromise: Promise<User | null> | null = null;

export interface GoogleSignInOutcome {
  user: User | null;
  errorMessage?: string;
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

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const runSignIn = async (): Promise<User | null> => {
    const credential = await signInWithPopup(auth, provider);
    return credential.user;
  };

  activePopupPromise = runSignIn();

  try {
    const user = await activePopupPromise;
    return { user };
  } catch (error: unknown) {
    const errCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: string }).code)
        : '';
    const errMsg = error instanceof Error ? error.message : String(error);

    if (errCode === 'auth/popup-closed-by-user' || errCode === 'auth/cancelled-popup-request') {
      return {
        user: null,
        errorMessage: 'ការចូលគណនី Google ត្រូវបានបោះបង់។',
      };
    }

    if (
      errCode === 'auth/popup-blocked' ||
      errMsg.includes('Pending promise was never set') ||
      errMsg.includes('INTERNAL ASSERTION FAILED')
    ) {
      return {
        user: null,
        errorMessage:
          'កម្មវិធីរុករកបានទប់ស្កាត់ផ្ទាំង Popup Google Sign-In។ សូមអនុញ្ញាត Popup ឬបើកកម្មវិធីនៅក្នុងផ្ទាំងថ្មី ដើម្បីចូលគណនី។',
      };
    }

    return {
      user: null,
      errorMessage: 'មិនអាចភ្ជាប់គណនី Google បានទេនាពេលនេះ។ ទិន្នន័យរបស់អ្នកនៅតែរក្សាទុកក្នុងឧបករណ៍។',
    };
  } finally {
    activePopupPromise = null;
  }
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}
