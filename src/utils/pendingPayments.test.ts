import { describe, expect, it } from 'vitest';
import { getActionablePendingPaymentIds } from './pendingPayments';

describe('getActionablePendingPaymentIds', () => {
  it('includes only awaiting payments owed to the current member in their group', () => {
    const ids = getActionablePendingPaymentIds({
      groups: [
        { group: { id: 'group-1' }, currentMemberId: 'member-a' },
        { group: { id: 'group-2' }, currentMemberId: 'member-b' },
      ],
      pendingSettlements: [
        {
          groupId: 'group-1',
          awaitingPayments: [
            { id: 'inbound', settlementId: 's1' },
            { id: 'outbound', settlementId: 's2' },
          ],
          breakdown: [
            { settlementId: 's1', toMemberId: 'member-a' },
            { settlementId: 's2', toMemberId: 'member-c' },
          ],
        },
        {
          groupId: 'group-2',
          awaitingPayments: [
            { id: 'other-group', settlementId: 's3' },
          ],
          breakdown: [{ settlementId: 's3', toMemberId: 'member-a' }],
        },
      ],
    });

    expect([...ids]).toEqual(['inbound']);
  });
});
