import React, { createContext, useCallback, useContext, useState } from 'react';
import type { UserRole } from '../types/domain';

interface AppStateContextValue {
  error: string | null;
  role: UserRole;
  setRole: (role: UserRole) => void;
  reloadData: () => Promise<void>;
  clearError: () => void;
}

const AppStateContext = createContext<AppStateContextValue | undefined>(undefined);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>('member');

  const reloadData = useCallback(async () => {
    // This is a no-op in the new architecture since each page fetches its own data
    // Kept for compatibility with components that call it
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return (
    <AppStateContext.Provider
      value={{
        error,
        role,
        setRole,
        reloadData,
        clearError,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
};

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}