import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  apiClient,
  ApiError,
  type ApiNetBalanceTransfer,
  type ApiReportResponse,
  type ApiReportType,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatINR } from '../../utils/format';

const REPORT_TABS: Array<{ id: ApiReportType; label: string; description: string }> = [
  {
    id: 'obligations',
    label: 'Billing Obligations',
    description: 'All generated member billing obligations and settlement statuses.',
  },
  {
    id: 'payments',
    label: 'Manual Payments',
    description: 'Approved and rejected manual-UPI payment verification records.',
  },
  {
    id: 'subscriptions',
    label: 'Collection by Subscription',
    description: 'Expected, collected, pending, overdue, and waived totals per subscription.',
  },
  {
    id: 'member-balances',
    label: 'Member Balances',
    description: 'Per-member expected, collected, pending, overdue, and waived totals.',
  },
];

const MONEY_KEYS = new Set(['amount', 'expected', 'collected', 'pending', 'overdue', 'waived']);

function formatCellLabel(key: string): string {
  if (key === 'display_name') return 'Name';
  if (key === 'expected') return 'Billed';
  if (key === 'collected') return 'Paid';
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const AdminReportsPage: React.FC = () => {
  const { selectedGroup } = useAuth();
  const { showToast } = useToast();
  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const [reportType, setReportType] = useState<ApiReportType>('obligations');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [report, setReport] = useState<ApiReportResponse | null>(null);
  const [netTransfers, setNetTransfers] = useState<ApiNetBalanceTransfer[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setReport(null);
      setNetTransfers([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, netBal] = await Promise.all([
        apiClient.getReport(selectedGroup.id, reportType, {
          status: statusFilter || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        }),
        apiClient.getNetBalances(selectedGroup.id),
      ]);
      setReport(data);
      setNetTransfers(netBal.transfers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load report.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage, reportType, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    if (!selectedGroup || !canManage || exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await apiClient.exportReportCsv(selectedGroup.id, reportType, {
        status: statusFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast({ title: `Exported ${filename}`, variant: 'success' });
    } catch (err) {
      showToast({
        title: err instanceof ApiError ? err.message : 'CSV export failed.',
        variant: 'error',
      });
    } finally {
      setExporting(false);
    }
  };

  const activeTab = REPORT_TABS.find((t) => t.id === reportType) ?? REPORT_TABS[0];
  const rows = report?.rows ?? [];
  const rawColumns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const columns =
    reportType === 'member-balances'
      ? rawColumns.filter((c) => c !== 'member_user_id' && c !== 'email' && c !== 'status')
      : rawColumns;

  return (
    <div className="space-y-6">
      <PageHeading
        title="Reports & Exports"
        description="Group-scoped financial summaries and formula-safe CSV exports."
        actions={
          selectedGroup &&
          canManage && (
            <Button
              variant="primary"
              size="sm"
              loading={exporting}
              disabled={loading || rows.length === 0}
              onClick={() => void handleExportCsv()}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          )
        }
      />

      {!selectedGroup && (
        <EmptyState
          title="No group selected"
          description="Select a group to view financial reports and export CSVs."
        />
      )}

      {selectedGroup && !canManage && (
        <StateBanner
          variant="warning"
          title="Administrator access required"
          description={`Your role in ${selectedGroup.name} is "${selectedGroup.my_role}". Only group admins and super admins can view reports or export CSV files.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load report"
          description={error}
          actionLabel="Retry"
          onAction={() => void loadReport()}
        />
      )}

      {selectedGroup && canManage && (
        <>
          <ContentSection
            title="Who owes whom"
            description="Simplified net settlement transfers across open recurring and one-time balances."
          >
            {netTransfers.length === 0 ? (
              <p className="text-xs text-[#59615B]">All balances are settled in {selectedGroup.name}.</p>
            ) : (
              <div className="divide-y divide-[#E8EBE7]">
                {netTransfers.map((t, idx) => (
                  <div
                    key={`${t.from_user_id}-${t.to_user_id}-${idx}`}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="text-[#202522]">
                      <span className="font-medium">{t.from_name}</span> owes{' '}
                      <span className="font-medium">{t.to_name}</span>
                    </span>
                    <span className="font-semibold tabular-nums text-[#202522]">
                      {formatINR(Number(t.amount))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </ContentSection>

          <div className="flex flex-wrap gap-2 border-b border-[#E8EBE7] pb-3">
            {REPORT_TABS.map((tab) => {
              const active = tab.id === reportType;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setReportType(tab.id);
                    setStatusFilter('');
                  }}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#253D32] text-white'
                      : 'bg-white text-[#59615B] border border-[#E8EBE7] hover:text-[#202522]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <ContentSection
            title={activeTab.label}
            description={`${activeTab.description} (${report?.total ?? 0} rows)`}
          >
            {(reportType === 'obligations' || reportType === 'payments') && (
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59615B]">Status</label>
                  <select
                    aria-label="Filter report by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
                  >
                    <option value="">All statuses</option>
                    {reportType === 'obligations' ? (
                      <>
                        <option value="pending">Pending</option>
                        <option value="paid">Paid</option>
                        <option value="overdue">Overdue</option>
                        <option value="waived">Waived</option>
                        <option value="cancelled">Cancelled</option>
                      </>
                    ) : (
                      <>
                        <option value="pending_verification">Pending verification</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Rejected</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59615B]">From date</label>
                  <input
                    type="date"
                    aria-label="Report from date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59615B]">To date</label>
                  <input
                    type="date"
                    aria-label="Report to date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {loading ? (
              <LoadingSkeleton variant="table" rows={5} />
            ) : rows.length === 0 ? (
              <EmptyState
                icon={<FileSpreadsheet className="h-5 w-5" />}
                title="No report rows"
                description="No records match the current report filters."
              />
            ) : (
              <div className="overflow-x-auto" tabIndex={0}>
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E8EBE7] text-xs font-medium text-[#59615B]">
                      {columns.map((col) => (
                        <th key={col} className="whitespace-nowrap py-2 pr-4">
                          {formatCellLabel(col)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBE7]">
                    {rows.map((row, idx) => (
                      <tr key={idx}>
                        {columns.map((col) => {
                          const val = row[col];
                          if (col === 'display_name' && reportType === 'member-balances') {
                            return (
                              <td key={col} className="py-2 pr-3 text-xs text-[#202522]">
                                <p className="font-medium">{String(val || '—')}</p>
                                {row.email && (
                                  <p className="text-[11px] text-[#59615B] truncate max-w-[180px]">
                                    {String(row.email)}
                                  </p>
                                )}
                              </td>
                            );
                          }
                          if (col === 'status' && typeof val === 'string') {
                            return (
                              <td key={col} className="whitespace-nowrap py-2.5 pr-4">
                                <span className="inline-flex items-center rounded-full bg-[#F6F7F5] px-2 py-0.5 text-xs font-medium capitalize text-[#202522]">
                                  {val.replace(/_/g, ' ')}
                                </span>
                              </td>
                            );
                          }
                          if (col === 'role' && typeof val === 'string') {
                            const roleLabel =
                              val === 'super_admin'
                                ? 'Super Admin'
                                : val === 'group_admin'
                                ? 'Admin'
                                : val === 'viewer'
                                ? 'Viewer'
                                : 'Member';
                            return (
                              <td key={col} className="whitespace-nowrap py-2.5 pr-4 text-xs text-[#202522]">
                                <span className="inline-flex items-center rounded bg-[#F6F7F5] px-2 py-0.5 font-medium text-[#202522]">
                                  {roleLabel}
                                </span>
                              </td>
                            );
                          }
                          if (MONEY_KEYS.has(col)) {
                            return (
                              <td
                                key={col}
                                className="whitespace-nowrap py-2.5 pr-4 font-medium tabular-nums text-[#202522]"
                              >
                                {formatINR(Number(val ?? 0))}
                              </td>
                            );
                          }
                          return (
                            <td
                              key={col}
                              className="whitespace-nowrap py-2.5 pr-4 text-xs text-[#202522]"
                            >
                              {val === null || val === undefined || val === '' ? '—' : String(val)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ContentSection>
        </>
      )}
    </div>
  );
};
