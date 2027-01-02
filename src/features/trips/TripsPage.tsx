import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarDays, Luggage, Plus, Users, Wallet, TrendingUp } from 'lucide-react';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Modal } from '../../components/ui/Modal';
import { StateBanner } from '../../components/ui/StateBanner';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { StaggerGroup, memberListItemVariants, PageWrap } from '../../components/ui/Motion';
import { PastelPanel, PastelDecoration } from '../../components/finance/FinUI';
import { FinIllustration } from '../../components/illustrations/FinIllustrations';
import { apiClient } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatShortDate, pluralize } from '../../utils/format';
import type { TripSummary } from '../../types/domain';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'];

function todayInput(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const STATUS_STYLES: Record<string, string> = {
  active: 'bg-lime-soft text-on-accent-tint',
  upcoming: 'bg-lavender text-on-lavender',
  completed: 'bg-success-container text-on-success-container',
  archived: 'bg-surface-container-high text-on-surface-variant',
};

export const TripCard: React.FC<{ trip: TripSummary }> = ({ trip }) => {
  const navigate = useNavigate();
  const netPaise = trip.myNetBalancePaise ?? 0;
  const netLabel = netPaise > 0 ? 'You are owed' : netPaise < 0 ? 'You owe' : 'Settled up';
  return (
    <motion.div variants={memberListItemVariants} className="h-full">
      <Card interactive className="h-full overflow-hidden">
        <button
          type="button"
          onClick={() => navigate(`/member/trips/${trip.id}`)}
          className="w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          aria-label={`Open trip ${trip.name}`}
        >
          <div className="relative h-28 bg-mint overflow-hidden">
            {trip.coverImageUrl ? (
              <img
                src={trip.coverImageUrl}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center bg-mint">
                <FinIllustration kind="suitcase" animated className="h-16 w-16" />
              </div>
            )}
            <span className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-label-sm font-label capitalize ${STATUS_STYLES[trip.status] || STATUS_STYLES.upcoming}`}>
              {trip.status}
            </span>
          </div>
          <CardContent className="p-gutter-md space-y-2.5">
            <div>
              <h3 className="text-title-md font-title text-on-surface break-words leading-snug">{trip.name}</h3>
              <p className="text-body-sm text-on-surface-variant truncate">{trip.destination}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 text-body-xs text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {trip.memberCount} {pluralize(trip.memberCount, 'member')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-lg bg-surface-container-low/70 p-2.5 min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Total spent</p>
                <p className="text-body-md font-title money tabular-nums text-on-surface truncate">
                  {formatCurrency((trip.totalSpentPaise ?? 0) / 100)}
                </p>
              </div>
              <div className="rounded-lg bg-surface-container-low/70 p-2.5 min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">{netLabel}</p>
                <p className={`text-body-md font-title money tabular-nums truncate ${netPaise > 0 ? 'text-success' : netPaise < 0 ? 'text-danger' : 'text-on-surface'}`}>
                  {netPaise === 0 ? formatCurrency(0) : formatCurrency(Math.abs(netPaise) / 100)}
                </p>
              </div>
            </div>
          </CardContent>
        </button>
      </Card>
    </motion.div>
  );
};

export const TripsPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    destination: '',
    startDate: todayInput(),
    endDate: todayInput(),
    description: '',
    budget: '',
    currency: 'INR',
    coverImageUrl: '',
    inviteEmails: '',
  });

  const loadTrips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.listTrips();
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load trips');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const sections = useMemo(() => {
    const trips: TripSummary[] = data?.trips ?? [];
    return {
      active: trips.filter((trip) => trip.status === 'active'),
      upcoming: trips.filter((trip) => trip.status === 'upcoming'),
      completed: trips.filter((trip) => trip.status === 'completed' || trip.status === 'archived'),
    };
  }, [data]);

  const openCreate = () => {
    setFormError(null);
    setForm({
      name: '',
      destination: '',
      startDate: todayInput(),
      endDate: todayInput(),
      description: '',
      budget: '',
      currency: 'INR',
      coverImageUrl: '',
      inviteEmails: '',
    });
    setModalOpen(true);
  };

  const handleCreate = async () => {
    setFormError(null);
    if (!form.name.trim() || !form.destination.trim()) {
      setFormError('Trip name and destination are required.');
      return;
    }
    if (!form.startDate || !form.endDate) {
      setFormError('Start date and end date are required.');
      return;
    }
    if (new Date(form.endDate).getTime() < new Date(form.startDate).getTime()) {
      setFormError('End date must be on or after the start date.');
      return;
    }
    if (form.budget !== '' && (!Number.isFinite(Number(form.budget)) || Number(form.budget) < 0)) {
      setFormError('Budget must be zero or a positive number.');
      return;
    }
    setCreating(true);
    try {
      const result = await apiClient.createTrip({
        name: form.name.trim(),
        destination: form.destination.trim(),
        description: form.description.trim() || undefined,
        startDate: form.startDate,
        endDate: form.endDate,
        budget: form.budget === '' ? undefined : form.budget,
        currency: form.currency,
        coverImageUrl: form.coverImageUrl.trim() || undefined,
      });
      const tripId = result.trip.id;

      const emails = form.inviteEmails
        .split(/[,\n]/)
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean);
      const failed: string[] = [];
      for (const email of Array.from(new Set(emails))) {
        try {
          await apiClient.inviteTripMember(tripId, email);
        } catch (err) {
          failed.push(`${email}: ${err instanceof Error ? err.message : 'could not invite'}`);
        }
      }

      showToast({ variant: 'success', title: 'Trip created', description: `${form.name.trim()} is ready.` });
      if (failed.length > 0) {
        showToast({
          variant: 'warning',
          title: 'Some invitations failed',
          description: failed.join(' · '),
        });
      }
      setModalOpen(false);
      navigate(`/member/trips/${tripId}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create trip');
    } finally {
      setCreating(false);
    }
  };

  const totals = data?.totals;
  const hasTrips = (data?.trips ?? []).length > 0;

  return (
    <PageWrap className="space-y-gutter-lg sm:space-y-gutter-xl">
      <PageHeading
        title="Trip Mode"
        subtitle="Plan trips, split costs with your group, and settle up after."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Create Trip
          </Button>
        }
      />

      {error && (
        <StateBanner
          variant="error"
          title="Could not load trips"
          description={error}
          actionLabel="Retry"
          onAction={loadTrips}
        />
      )}

      {loading ? (
        <LoadingSkeleton variant="overview" />
      ) : (
        <>
          <StaggerGroup respectReducedMotion className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-gutter-sm sm:gap-gutter-md">
            {[
              { label: 'Total trip spending', value: formatCurrency((totals?.totalTripSpendingPaise ?? 0) / 100), Icon: TrendingUp, tone: 'sky' as const },
              { label: 'Your contribution', value: formatCurrency((totals?.totalContributionPaise ?? 0) / 100), Icon: Wallet, tone: 'peach' as const },
              {
                label: 'Outstanding trip balance',
                value: `${(totals?.outstandingTripBalancePaise ?? 0) > 0 ? '+' : (totals?.outstandingTripBalancePaise ?? 0) < 0 ? '-' : ''}${formatCurrency(Math.abs(totals?.outstandingTripBalancePaise ?? 0) / 100)}`,
                Icon: Luggage,
                tone: 'mint' as const,
              },
            ].map(({ label, value, Icon, tone }) => (
              <motion.div key={label} variants={memberListItemVariants}>
                <PastelPanel tone={tone} className="p-gutter-md sm:p-gutter-lg shadow-card h-full">
                  <PastelDecoration tone={tone} />
                  <div className="relative flex items-center justify-between gap-2">
                    <p className="text-label-sm font-label opacity-90">{label}</p>
                    <span className="w-8 h-8 rounded-lg bg-white/80 dark:bg-black/25 flex items-center justify-center shrink-0" aria-hidden="true">
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="relative text-2xl font-display money tabular-nums mt-1 break-words">{value}</p>
                </PastelPanel>
              </motion.div>
            ))}
          </StaggerGroup>

          {!hasTrips ? (
            <Card>
              <CardContent className="py-gutter-xl">
                <EmptyState
                  icon={<FinIllustration kind="suitcase" animated className="w-20 h-20" />}
                  title="No trips yet"
                  description="Create a trip to track shared travel costs, budgets, itinerary and settlements in one place."
                  action={
                    <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                      Create your first trip
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-gutter-lg sm:space-y-gutter-xl">
              {(['active', 'upcoming', 'completed'] as const).map((key) => {
                const trips = sections[key];
                if (key === 'completed' && trips.length === 0) return null;
                const titles = {
                  active: 'Active Trips',
                  upcoming: 'Upcoming Trips',
                  completed: 'Completed Trips',
                };
                return (
                  <section key={key} aria-labelledby={`trips-${key}`}>
                    <div className="flex items-center justify-between gap-3 mb-gutter-md">
                      <h2 id={`trips-${key}`} className="text-title-lg font-title text-on-surface">
                        {titles[key]}
                      </h2>
                      <span className="text-body-sm text-on-surface-variant">{trips.length}</span>
                    </div>
                    {trips.length === 0 ? (
                      <Card>
                        <CardContent className="py-gutter-lg text-center">
                          <p className="text-body-sm text-on-surface-variant">
                            {key === 'active' ? 'No active trips right now.' : 'No upcoming trips planned yet.'}
                          </p>
                        </CardContent>
                      </Card>
                    ) : (
                      <StaggerGroup respectReducedMotion className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
                        {trips.map((trip) => (
                          <TripCard key={trip.id} trip={trip} />
                        ))}
                      </StaggerGroup>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!creating) setModalOpen(false);
        }}
        title="Create Trip"
        size="md"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setModalOpen(false)} disabled={creating} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" form="create-trip-form" loading={creating} className="w-full sm:w-auto">
              Create Trip
            </Button>
          </>
        }
      >
        <form
          id="create-trip-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleCreate();
          }}
          className="space-y-gutter-md"
        >
          {formError && <StateBanner variant="error" title="Check the form" description={formError} compact />}
          <Input
            label="Trip name"
            placeholder="e.g. Goa Beach Trip"
            value={form.name}
            onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            required
          />
          <Input
            label="Destination"
            placeholder="e.g. Goa, India"
            value={form.destination}
            onChange={(event) => setForm((prev) => ({ ...prev, destination: event.target.value }))}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Input
              label="Start date"
              type="date"
              value={form.startDate}
              onChange={(event) => setForm((prev) => ({ ...prev, startDate: event.target.value }))}
              required
            />
            <Input
              label="End date"
              type="date"
              value={form.endDate}
              min={form.startDate}
              onChange={(event) => setForm((prev) => ({ ...prev, endDate: event.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Input
              label="Estimated budget (optional)"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={form.budget}
              onChange={(event) => setForm((prev) => ({ ...prev, budget: event.target.value }))}
            />
            <Select
              label="Currency"
              value={form.currency}
              onChange={(event) => setForm((prev) => ({ ...prev, currency: event.target.value }))}
              options={CURRENCIES.map((code) => ({ value: code, label: code }))}
            />
          </div>
          <Input
            label="Cover image URL (optional)"
            type="url"
            placeholder="https://..."
            value={form.coverImageUrl}
            onChange={(event) => setForm((prev) => ({ ...prev, coverImageUrl: event.target.value }))}
          />
          <Textarea
            label="Description (optional)"
            placeholder="What is this trip about?"
            rows={2}
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
          />
          <div>
            <Textarea
              label="Invite SubTrack members by email (optional)"
              placeholder="friend@example.com, another@example.com"
              rows={2}
              value={form.inviteEmails}
              onChange={(event) => setForm((prev) => ({ ...prev, inviteEmails: event.target.value }))}
            />
            <p className="text-body-xs text-on-surface-variant mt-1">
              You become the trip admin. Each email must belong to an existing SubTrack account.
            </p>
          </div>
        </form>
      </Modal>
    </PageWrap>
  );
};
