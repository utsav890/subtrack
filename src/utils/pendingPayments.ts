interface PendingPaymentDashboard {
  groups: Array<{ group: { id: string }; currentMemberId?: string }>;
  pendingSettlements: Array<{
    groupId: string;
    awaitingPayments?: Array<{ id: string; settlementId?: string }>;
    breakdown?: Array<{ settlementId: string; toMemberId: string }>;
  }>;
}

export function getActionablePendingPaymentIds(
  dashboard: PendingPaymentDashboard,
): Set<string> {
  const memberByGroup = new Map(
    dashboard.groups.map((group) => [group.group.id, group.currentMemberId]),
  );
  const paymentIds = new Set<string>();

  for (const settlement of dashboard.pendingSettlements) {
    const currentMemberId = memberByGroup.get(settlement.groupId);
    if (!currentMemberId) continue;

    for (const payment of settlement.awaitingPayments ?? []) {
      if (
        payment.settlementId &&
        settlement.breakdown?.some(
          (obligation) =>
            obligation.settlementId === payment.settlementId &&
            obligation.toMemberId === currentMemberId,
        )
      ) {
        paymentIds.add(payment.id);
      }
    }
  }

  return paymentIds;
}
