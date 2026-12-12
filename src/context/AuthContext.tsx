import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiClient,
  refreshSessionViaCookie,
  tokenStorage,
  type AcceptInvitationResponse,
  type ApiGroup,
  type ApiUser,
} from '../services/apiClient';

interface AuthContextValue {
  user: ApiUser | null;
  groups: ApiGroup[];
  selectedGroupId: string | null;
  selectedGroup: ApiGroup | null;
  setSelectedGroupId: (id: string) => void;
  unreadNotificationsCount: number;
  refreshUnreadCount: () => Promise<void>;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (email: string, password: string) => Promise<{ user: ApiUser; groups: ApiGroup[] }>;
  register: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ user: ApiUser; groups: ApiGroup[] }>;
  logout: () => Promise<void>;
  refreshGroups: () => Promise<ApiGroup[]>;
  updateCurrentUser: (next: ApiUser) => void;
  acceptInvitation: (token: string) => Promise<AcceptInvitationResponse>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [groups, setGroups] = useState<ApiGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const refreshed = await refreshSessionViaCookie();
        if (!refreshed || ignore) return;
        const myGroups = await apiClient.listGroups();
        if (ignore) return;
        setUser(refreshed.user);
        setGroups(myGroups);
        setSelectedGroupId((prev) =>
          prev && myGroups.some((g) => g.id === prev) ? prev : myGroups[0]?.id ?? null
        );
      } catch {
        if (!ignore) {
          tokenStorage.clear();
          setUser(null);
          setGroups([]);
          setSelectedGroupId(null);
        }
      } finally {
        if (!ignore) setIsInitializing(false);
      }
    })();

    return () => {
      ignore = true;
    };
  }, []);

  const refreshGroups = useCallback(async () => {
    const myGroups = await apiClient.listGroups();
    setGroups(myGroups);
    setSelectedGroupId((prev) =>
      prev && myGroups.some((g) => g.id === prev) ? prev : myGroups[0]?.id ?? null
    );
    return myGroups;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiClient.login({ email, password });
    tokenStorage.setAccess(res.access_token);
    setUser(res.user);
    const myGroups = await apiClient.listGroups();
    setGroups(myGroups);
    setSelectedGroupId(myGroups[0]?.id ?? null);
    return { user: res.user, groups: myGroups };
  }, []);

  const register = useCallback(
    async (email: string, password: string, displayName: string) => {
      const res = await apiClient.register({
        email,
        password,
        display_name: displayName,
      });
      tokenStorage.setAccess(res.access_token);
      setUser(res.user);
      const myGroups = await apiClient.listGroups();
      setGroups(myGroups);
      setSelectedGroupId(myGroups[0]?.id ?? null);
      return { user: res.user, groups: myGroups };
    },
    []
  );

  const logout = useCallback(async () => {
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

  const acceptInvitation = useCallback(
    async (token: string) => {
      const res = await apiClient.acceptInvitation(token);
      const myGroups = await apiClient.listGroups();
      setGroups(myGroups);
      setSelectedGroupId(res.group_id);
      return res;
    },
    []
  );

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null;

  const refreshUnreadCount = useCallback(async () => {
    if (!user || !selectedGroup || selectedGroup.my_role === 'viewer') {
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
        unreadNotificationsCount,
        refreshUnreadCount,
        isAuthenticated: Boolean(user),
        isInitializing,
        login,
        register,
        logout,
        refreshGroups,
        updateCurrentUser: setUser,
        acceptInvitation,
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
