export function formatCurrency(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  const abs = Math.abs(num);
  const hasFraction = abs % 1 !== 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: hasFraction ? 2 : 0,
    minimumFractionDigits: hasFraction ? 2 : 0,
  }).format(abs);
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function toSafeDate(input: unknown): Date | null {
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  if (typeof input === 'string' || typeof input === 'number') {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatShortDate(isoDate: string): string {
  const date = toSafeDate(isoDate);
  if (!date) return typeof isoDate === 'string' && isoDate ? isoDate : '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatMonthDay(isoDate: string): string {
  const date = toSafeDate(isoDate);
  if (!date) return typeof isoDate === 'string' && isoDate ? isoDate : '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function formatRelativeDate(isoDate: string): string {
  const date = toSafeDate(isoDate);
  if (!date) return typeof isoDate === 'string' && isoDate ? isoDate : '—';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatShortDate(date.toISOString());
}

export function pluralize(count: number, singular: string, plural?: string): string {
  if (count === 1) return singular;
  return plural ?? `${singular}s`;
}

export function getInitials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatDisplayText(value?: string | null): string {
  if (!value) return '';
  return value.replace(/\b[A-Za-z][A-Za-z'-]*/g, (word) => {
    if (/[A-Z]/.test(word.slice(1))) return word;
    return `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`;
  });
}