import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { MockDatabase } from '../data/mockData';
import { initialMockDatabase } from '../data/mockData';
import { mockService } from '../services/mockService';
import type {
  BillingStatus,
  GroupSettings,
  PaymentMethod,
  ReminderChannel,
  UserRole,
} from '../types/domain';

interface AppStateContextValue {
  db: MockDatabase;
  loading: boolean;
  error: string | null;
  role: UserRole;
  setRole: (role: UserRole) => void;
  selectedGroupId: string;
  setSelectedGroupId: (id: string) => void;
  previewMemberId: string;
  setPreviewMemberId: (id: string) => void;
  reloadData: (simulateError?: boolean) => Promise<void>;
  triggerSimulatedError: () => void;
  clearError: () => void;
  // Mutations
  addMember: (input: {
    name: string;
    email: string;
    phone: string;
    upiHandle?: string;
  }) => void;
  createSubscription: (input: {
    name: string;
    provider: string;
    planName: string;
    monthlyCost: number;
    billingDay: number;
    splitMode?: 'equal' | 'custom';
    allocations: { memberId: string; amount: number }[];
  }) => void;
  generateBillingCycle: (input: {
    subscriptionId: string;
    label: string;
    dueDate: string;
  }) => void;
  sendReminder: (input: {
    billingItemId: string;
    channel: ReminderChannel;
    message: string;
  }) => void;
  updateBillingStatus: (billingItemId: string, status: BillingStatus) => void;
  simulateMemberPayment: (billingItemId: string, method: PaymentMethod) => void;
  toggleReminderRule: (ruleId: string) => void;
  markAllNotificationsRead: (memberId: string) => void;
  updateSettings: (settings: GroupSettings) => void;
}

const AppStateContext = createContext<AppStateContextValue | undefined>(undefined);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<MockDatabase>(initialMockDatabase);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>('admin');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('grp_weekend');
  const [previewMemberId, setPreviewMemberId] = useState<string>('mem_neha');

  const reloadData = useCallback(async (simulateError = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await mockService.loadInitialData();
      if (simulateError) {
        throw new Error('Unable to reach local mock service. Try again.');
      }
      setDb(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    mockService
      .loadInitialData()
      .then((data) => {
        if (!ignore) {
          setDb(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err instanceof Error ? err.message : 'Something went wrong.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  const triggerSimulatedError = useCallback(() => {
    setError('Simulated network error: could not sync latest group ledger.');
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const addMember = useCallback(
    (input: { name: string; email: string; phone: string; upiHandle?: string }) => {
      setDb((prev) =>
        mockService.createMember(prev, {
          ...input,
          groupId: selectedGroupId,
        })
      );
    },
    [selectedGroupId]
  );

  const createSubscription = useCallback(
    (input: {
      name: string;
      provider: string;
      planName: string;
      monthlyCost: number;
      billingDay: number;
      splitMode?: 'equal' | 'custom';
      allocations: { memberId: string; amount: number }[];
    }) => {
      setDb((prev) =>
        mockService.createSubscription(prev, {
          ...input,
          groupId: selectedGroupId,
        })
      );
    },
    [selectedGroupId]
  );

  const generateBillingCycle = useCallback(
    (input: { subscriptionId: string; label: string; dueDate: string }) => {
      setDb((prev) =>
        mockService.generateBillingCycle(prev, {
          ...input,
          groupId: selectedGroupId,
        })
      );
    },
    [selectedGroupId]
  );

  const sendReminder = useCallback(
    (input: { billingItemId: string; channel: ReminderChannel; message: string }) => {
      setDb((prev) =>
        mockService.sendReminder(prev, {
          ...input,
          groupId: selectedGroupId,
        })
      );
    },
    [selectedGroupId]
  );

  const updateBillingStatus = useCallback((billingItemId: string, status: BillingStatus) => {
    setDb((prev) => mockService.updateBillingItemStatus(prev, billingItemId, status));
  }, []);

  const simulateMemberPayment = useCallback(
    (billingItemId: string, method: PaymentMethod) => {
      setDb((prev) => mockService.simulateMemberPayment(prev, { billingItemId, method }));
    },
    []
  );

  const toggleReminderRule = useCallback((ruleId: string) => {
    setDb((prev) => ({
      ...prev,
      reminderRules: prev.reminderRules.map((r) =>
        r.id === ruleId ? { ...r, enabled: !r.enabled } : r
      ),
    }));
  }, []);

  const markAllNotificationsRead = useCallback((memberId: string) => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.memberId === memberId ? { ...n, read: true } : n
      ),
    }));
  }, []);

  const updateSettings = useCallback((settings: GroupSettings) => {
    setDb((prev) => mockService.updateGroupSettings(prev, settings));
  }, []);

  return (
    <AppStateContext.Provider
      value={{
        db,
        loading,
        error,
        role,
        setRole,
        selectedGroupId,
        setSelectedGroupId,
        previewMemberId,
        setPreviewMemberId,
        reloadData,
        triggerSimulatedError,
        clearError,
        addMember,
        createSubscription,
        generateBillingCycle,
        sendReminder,
        updateBillingStatus,
        simulateMemberPayment,
        toggleReminderRule,
        markAllNotificationsRead,
        updateSettings,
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
