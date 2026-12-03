export type GoogleAuthErrorKind =
  | 'cancelled'
  | 'popup_blocked'
  | 'unauthorized_domain'
  | 'network'
  | 'operation_not_allowed'
  | 'unknown';

export interface ClassifiedAuthError {
  kind: GoogleAuthErrorKind;
  userMessage: string;
  shouldFallbackToRedirect: boolean;
  unauthorizedDomain?: string;
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

export function extractFirebaseErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message?: unknown }).message || '');
  }
  return String(error || '');
}

export function classifyGoogleAuthError(
  error: unknown,
  hostname: string,
  isInIframe: boolean
): ClassifiedAuthError {
  const errCode = extractFirebaseErrorCode(error);
  const errMsg = extractFirebaseErrorMessage(error);

  if (
    errCode === 'auth/popup-closed-by-user' ||
    errCode === 'auth/cancelled-popup-request'
  ) {
    return {
      kind: 'cancelled',
      userMessage: 'ការចូលគណនី Google ត្រូវបានបោះបង់។',
      shouldFallbackToRedirect: false,
    };
  }

  if (
    errCode === 'auth/unauthorized-domain' ||
    errMsg.includes('unauthorized-domain')
  ) {
    const cleanHost = hostname || 'domain នេះ';
    return {
      kind: 'unauthorized_domain',
      userMessage: `ដែន "${cleanHost}" មិនទាន់ត្រូវបានអនុញ្ញាតក្នុង Firebase Authentication ទេ។ សូមបន្ថែម "${cleanHost}" ទៅក្នុង Authorized domains។`,
      shouldFallbackToRedirect: false,
      unauthorizedDomain: cleanHost,
    };
  }

  if (
    errCode === 'auth/popup-blocked' ||
    errCode === 'auth/operation-not-supported-in-this-environment' ||
    errMsg.includes('Pending promise was never set') ||
    errMsg.includes('INTERNAL ASSERTION FAILED')
  ) {
    return {
      kind: 'popup_blocked',
      userMessage:
        'កម្មវិធីរុករកបានទប់ស្កាត់ផ្ទាំង Popup Google Sign-In។ សូមអនុញ្ញាត Popup ឬបើកកម្មវិធីនៅក្នុងផ្ទាំងថ្មី ដើម្បីចូលគណនី។',
      shouldFallbackToRedirect: !isInIframe,
    };
  }

  if (errCode === 'auth/network-request-failed') {
    return {
      kind: 'network',
      userMessage: 'មានបញ្ហាការតភ្ជាប់អ៊ីនធឺណិត មិនអាចចូលគណនី Google បានទេ។',
      shouldFallbackToRedirect: false,
    };
  }

  if (errCode === 'auth/operation-not-allowed') {
    return {
      kind: 'operation_not_allowed',
      userMessage: 'Google Sign-In មិនទាន់ត្រូវបានបើកដំណើរការក្នុង Firebase Console ទេ។',
      shouldFallbackToRedirect: false,
    };
  }

  return {
    kind: 'unknown',
    userMessage: errCode
      ? `មិនអាចភ្ជាប់គណនី Google បានទេ (${errCode})។ ទិន្នន័យរបស់អ្នកនៅតែរក្សាទុកក្នុងឧបករណ៍។`
      : 'មិនអាចភ្ជាប់គណនី Google បានទេនាពេលនេះ។ ទិន្នន័យរបស់អ្នកនៅតែរក្សាទុកក្នុងឧបករណ៍។',
    shouldFallbackToRedirect: false,
  };
}
