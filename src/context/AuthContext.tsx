import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  apiClient,
  abortAllRequests,
  refreshSessionViaCookie,
  tokenStorage,
  type ApiUser,
  type ApiGroup,
} from '../services/apiClient';
import type { ThemePreference } from '../types/domain';

interface AuthContextValue {
  user: ApiUser | null;
  groups: ApiGroup[];
  selectedGroupId: string | null;
  selectedGroup: ApiGroup | null;
  setSelectedGroupId: (id: string) => void;
  isSuperAdmin: boolean;
  unreadNotificationsCount: number;
  refreshUnreadCount: () => Promise<void>;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (email: string, password: string) => Promise<{ user: ApiUser; groups: ApiGroup[] }>;
  register: (email: string, password: string, displayName: string) => Promise<{ user: ApiUser; groups: ApiGroup[] }>;
  logout: () => Promise<void>;
  updateThemePreference: (preference: ThemePreference) => Promise<void>;
  refreshGroups: () => Promise<ApiGroup[]>;
  updateCurrentUser: (next: ApiUser) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [groups, setGroups] = useState<ApiGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  // Set to true during logout so that any in-flight requests that resolve
  // after logout cannot restore auth state or trigger UI updates for the
  // previous session. Reset to false at the start of login/register.
  const logoutCancelled = useRef<boolean>(false);

  const isSuperAdmin = user?.role === 'super_admin';

  useEffect(() => {
    let ignore = false;
    (async () => {
      let refreshed: { user: ApiUser; groups?: ApiGroup[] } | null = null;
      let myGroups: ApiGroup[] = [];
      try {
        // Refresh the session first. If there is no token or it is invalid,
        // refreshSessionViaCookie() returns null and we skip all follow-up calls.
        refreshed = await refreshSessionViaCookie();

        if (refreshed) {
          // Only fetch groups if the session is valid. If listGroups 401s (token
          // expired between refresh and this call), retry once after the refresh.
          // Non-401 errors (429 rate-limit, 5xx, network) must NOT log the user
          // out — keep the session and show an empty/error state instead.
          try {
            myGroups = await apiClient.listGroups();
          } catch (err) {
            if ((err as { statusCode?: number })?.statusCode === 401) {
              refreshed = await refreshSessionViaCookie().catch(() => null);
              if (refreshed) {
                myGroups = await apiClient.listGroups();
              } else {
                myGroups = [];
              }
            } else {
              myGroups = [];
            }
          }
        }
      } catch {
        refreshed = null;
        myGroups = [];
      }
      if (ignore) return;
      if (logoutCancelled.current) return;
      if (!refreshed) {
        tokenStorage.clear();
        setUser(null);
        setGroups([]);
        setSelectedGroupId(null);
        setIsInitializing(false);
        return;
      }
      setUser(refreshed.user);
      setGroups(myGroups);
      setSelectedGroupId((prev) =>
        prev && myGroups.some((g: ApiGroup) => g.id === prev) ? prev : myGroups[0]?.id ?? null
      );
      setIsInitializing(false);
    })();

    return () => {
      ignore = true;
    };
  }, []);

  const refreshGroups = useCallback(async () => {
    const myGroups = await apiClient.listGroups();
    setGroups(myGroups);
    setSelectedGroupId((prev) =>
      prev && myGroups.some((g: ApiGroup) => g.id === prev) ? prev : myGroups[0]?.id ?? null
    );
    return myGroups;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    logoutCancelled.current = false;
    const res = await apiClient.login({ email, password });
    if (res.access_token) tokenStorage.setAccess(res.access_token);
    else tokenStorage.clear();
    setUser(res.user);
    const myGroups = res.user.role === 'super_admin'
      ? await apiClient.listGroups()
      : (res.groups ?? []);
    setGroups(myGroups);
    setSelectedGroupId(myGroups[0]?.id ?? null);
    return { user: res.user, groups: myGroups };
  }, []);

  const register = useCallback(
    async (email: string, password: string, displayName: string) => {
      logoutCancelled.current = false;
      const res = await apiClient.register({
        email,
        password,
        display_name: displayName,
      });
      if (res.access_token) tokenStorage.setAccess(res.access_token);
      else tokenStorage.clear();
      setUser(res.user);
      const myGroups = res.user.role === 'super_admin'
        ? await apiClient.listGroups()
        : (res.groups ?? []);
      setGroups(myGroups);
      setSelectedGroupId(myGroups[0]?.id ?? null);
      return { user: res.user, groups: myGroups };
    },
    []
  );

  const logout = useCallback(async () => {
    logoutCancelled.current = true;
    abortAllRequests();
    try {
      await apiClient.logout();
    } catch {
      // Always clear local session even if server call fails
    }
    tokenStorage.clear();
    setUser(null);
    setGroups([]);
    setSelectedGroupId(null);
  }, []);

  const updateThemePreference = useCallback(async (preference: ThemePreference) => {
    if (!user) throw new Error('Not authenticated');
    const previousPreference = user.themePreference;
    setUser((current) => current && { ...current, themePreference: preference });
    try {
      const result = await apiClient.updateProfile({ themePreference: preference });
      setUser((current) =>
        current?.id === user.id
          ? { ...current, themePreference: result.user.themePreference }
          : current
      );
    } catch (error) {
      setUser((current) =>
        current?.id === user.id ? { ...current, themePreference: previousPreference } : current
      );
      throw error;
    }
  }, [user]);

  const selectedGroup = (groups ?? []).find((g) => g.id === selectedGroupId) ?? (groups ?? [])[0] ?? null;

  const refreshUnreadCount = useCallback(async () => {
    if (!user || !selectedGroup) {
      setUnreadNotificationsCount(0);
      return;
    }
    try {
      const res = await apiClient.listMyNotifications(selectedGroup.id);
      setUnreadNotificationsCount(res.unread_count);
    } catch {
      setUnreadNotificationsCount(0);
    }
  }, [user, selectedGroup]);

  useEffect(() => {
    refreshUnreadCount();
  }, [refreshUnreadCount]);

  return (
    <AuthContext.Provider
      value={{
        user,
        groups,
        selectedGroupId: selectedGroup?.id ?? null,
        selectedGroup,
        setSelectedGroupId,
        isSuperAdmin,
        unreadNotificationsCount,
        refreshUnreadCount,
        isAuthenticated: Boolean(user),
        isInitializing,
        login,
        register,
        logout,
        updateThemePreference,
        refreshGroups,
        updateCurrentUser: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}