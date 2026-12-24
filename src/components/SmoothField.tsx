import React, { useEffect, useRef, useState } from 'react';

interface BaseSmoothFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  onCommit?: () => void;
  debounceMs?: number;
}

export type SmoothInputProps = BaseSmoothFieldProps &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;

export type SmoothTextareaProps = BaseSmoothFieldProps &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>;

/**
 * Uncontrolled-feel local draft hook with IME composition guard.
 * Prevents cursor jumps and Khmer text reverting during rapid typing or cloud sync echoes.
 */
function useSmoothDraft(
  value: string,
  onValueChange: (value: string) => void,
  onCommit: (() => void) | undefined,
  debounceMs: number,
) {
  const [localValue, setLocalValue] = useState(value);
  const isFocusedRef = useRef(false);
  const isComposingRef = useRef(false);
  const isDirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEmittedRef = useRef<string>(value);
  const localValueRef = useRef<string>(value);
  const onValueChangeRef = useRef(onValueChange);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onValueChangeRef.current = onValueChange;
  }, [onValueChange]);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    localValueRef.current = localValue;
  }, [localValue]);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // Sync external changes (template apply, session switch, JSON import) only when user is not actively typing
  useEffect(() => {
    if (isFocusedRef.current || isComposingRef.current) return;
    if (value !== localValueRef.current) {
      clearTimer();
      isDirtyRef.current = false;
      lastEmittedRef.current = value;
      localValueRef.current = value;
      setLocalValue(value);
    }
  }, [value]);

  const flush = (nextValue: string, shouldCommit: boolean) => {
    clearTimer();
    const changedSinceEmit = nextValue !== lastEmittedRef.current;
    const wasDirty = isDirtyRef.current || changedSinceEmit;
    if (changedSinceEmit) {
      lastEmittedRef.current = nextValue;
      onValueChangeRef.current(nextValue);
    }
    if (wasDirty) {
      isDirtyRef.current = false;
      if (shouldCommit) {
        onCommitRef.current?.();
      }
    }
  };

  const scheduleEmit = (nextValue: string) => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (!isComposingRef.current && nextValue !== lastEmittedRef.current) {
        lastEmittedRef.current = nextValue;
        onValueChangeRef.current(nextValue);
      }
    }, debounceMs);
  };

  // Flush any unsaved text on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      if (isDirtyRef.current && localValueRef.current !== lastEmittedRef.current) {
        lastEmittedRef.current = localValueRef.current;
        onValueChangeRef.current(localValueRef.current);
      }
    };
  }, []);

  const handleChange = (nextValue: string) => {
    localValueRef.current = nextValue;
    isDirtyRef.current = true;
    setLocalValue(nextValue);
    if (!isComposingRef.current) {
      scheduleEmit(nextValue);
    }
  };

  const handleFocus = () => {
    isFocusedRef.current = true;
  };

  const handleBlur = (currentValue: string) => {
    isFocusedRef.current = false;
    isComposingRef.current = false;
    localValueRef.current = currentValue;
    flush(currentValue, true);
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
    clearTimer();
  };

  const handleCompositionEnd = (currentValue: string) => {
    isComposingRef.current = false;
    localValueRef.current = currentValue;
    isDirtyRef.current = true;
    setLocalValue(currentValue);
    scheduleEmit(currentValue);
  };

  return {
    localValue,
    handleChange,
    handleFocus,
    handleBlur,
    handleCompositionStart,
    handleCompositionEnd,
  };
}

export const SmoothInput: React.FC<SmoothInputProps> = ({
  value,
  onValueChange,
  onCommit,
  debounceMs = 220,
  onFocus,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
  ...rest
}) => {
  const draft = useSmoothDraft(value, onValueChange, onCommit, debounceMs);

  return (
    <input
      {...rest}
      value={draft.localValue}
      onChange={(e) => draft.handleChange(e.currentTarget.value)}
      onFocus={(e) => {
        draft.handleFocus();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        draft.handleBlur(e.currentTarget.value);
        onBlur?.(e);
      }}
      onCompositionStart={(e) => {
        draft.handleCompositionStart();
        onCompositionStart?.(e);
      }}
      onCompositionEnd={(e) => {
        draft.handleCompositionEnd(e.currentTarget.value);
        onCompositionEnd?.(e);
      }}
    />
  );
};

export const SmoothTextarea: React.FC<SmoothTextareaProps> = ({
  value,
  onValueChange,
  onCommit,
  debounceMs = 220,
  onFocus,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
  ...rest
}) => {
  const draft = useSmoothDraft(value, onValueChange, onCommit, debounceMs);

  return (
    <textarea
      {...rest}
      value={draft.localValue}
      onChange={(e) => draft.handleChange(e.currentTarget.value)}
      onFocus={(e) => {
        draft.handleFocus();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        draft.handleBlur(e.currentTarget.value);
        onBlur?.(e);
      }}
      onCompositionStart={(e) => {
        draft.handleCompositionStart();
        onCompositionStart?.(e);
      }}
      onCompositionEnd={(e) => {
        draft.handleCompositionEnd(e.currentTarget.value);
        onCompositionEnd?.(e);
      }}
    />
  );
};
