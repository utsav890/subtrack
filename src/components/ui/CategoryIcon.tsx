import React from 'react';
import {
  Utensils,
  Car,
  Film,
  ShoppingBag,
  Receipt,
  Plane,
  HeartPulse,
  GraduationCap,
  MoreHorizontal,
  type LucideProps,
} from 'lucide-react';
import { matchCustomExpenseIcon } from '../../utils/customExpenseIcons';

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<LucideProps>> = {
  food: Utensils,
  transport: Car,
  entertainment: Film,
  shopping: ShoppingBag,
  bills: Receipt,
  travel: Plane,
  health: HeartPulse,
  education: GraduationCap,
  utilities: Receipt,
  other: MoreHorizontal,
};

export const CATEGORY_LABELS: Record<string, string> = {
  food: 'Food & Drinks',
  transport: 'Transport',
  entertainment: 'Entertainment',
  shopping: 'Shopping',
  bills: 'Bills & Utilities',
  travel: 'Travel',
  health: 'Health',
  education: 'Education',
  utilities: 'Utilities',
  other: 'Other',
};

export type ExpenseBrand = 'flipkart' | 'zepto' | 'instamart' | 'blinkit' | 'bigbasket';

export interface ExpenseBrandMeta {
  id: ExpenseBrand;
  label: string;
}

const BRAND_RULES: Array<{ pattern: RegExp; meta: ExpenseBrandMeta }> = [
  { pattern: /\bflipkart\b/i, meta: { id: 'flipkart', label: 'Flipkart' } },
  { pattern: /\bzepto\b/i, meta: { id: 'zepto', label: 'Zepto' } },
  { pattern: /\binstamart\b/i, meta: { id: 'instamart', label: 'Instamart' } },
  { pattern: /\bblinkit\b/i, meta: { id: 'blinkit', label: 'Blinkit' } },
  { pattern: /\b(?:big\s*basket|bb\s*now)\b/i, meta: { id: 'bigbasket', label: 'BigBasket' } },
];

export function detectExpenseBrand(title?: string | null): ExpenseBrandMeta | null {
  const text = String(title || '').trim();
  if (!text) return null;
  for (const rule of BRAND_RULES) {
    if (rule.pattern.test(text)) return rule.meta;
  }
  return null;
}

export function detectMatchedIconLabel(title?: string | null): string | null {
  const custom = matchCustomExpenseIcon(title);
  if (custom) return custom.label;
  return detectExpenseBrand(title)?.label ?? null;
}

const BrandSvg: React.FC<{ brand: ExpenseBrand; className?: string }> = ({ brand, className = 'h-5 w-5' }) => {
  switch (brand) {
    case 'flipkart':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#2874F0" />
          <path
            d="M11 10.5C11 8.5 13 7 16 7s5 1.5 5 3.5h-2.2c0-1-1.1-1.7-2.8-1.7s-2.8.7-2.8 1.7H11Z"
            fill="#FFE500"
          />
          <rect x="8.5" y="10.5" width="15" height="14.5" rx="3" fill="#FFE500" />
          <path
            d="M18.2 14.5h-1.8c-.6 0-.9.3-.9.9v1.1h2.5l-.4 2.1h-2.1v5.2h-2.3v-5.2h-1.4v-2.1h1.4v-1.2c0-1.8 1.1-2.9 3-2.9h2v2.1Z"
            fill="#2874F0"
          />
        </svg>
      );
    case 'zepto':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#4C1D95" />
          <path
            d="M9.5 10.5h13l-6.2 6.8h5.7L11.5 23.5l2.3-4.8H9.5l5.4-5.7H9.5v-2.5Z"
            fill="#C9F36A"
          />
        </svg>
      );
    case 'instamart':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#FC8019" />
          <path
            d="M17.4 7.5 10.8 17h4.9l-1.1 7.5 6.6-9.5h-4.9l1.1-7.5Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'blinkit':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#F8CB46" />
          <path
            d="M9 12.5h14l-1.4 9.5a2 2 0 0 1-2 1.7h-7.2a2 2 0 0 1-2-1.7L9 12.5Z"
            fill="#171923"
          />
          <path
            d="M12.5 12.5a3.5 3.5 0 0 1 7 0"
            fill="none"
            stroke="#171923"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path d="M16.8 14.5 13.5 18.2h2.3l-.7 3.3 3.4-3.8h-2.3l.6-3.2Z" fill="#F8CB46" />
        </svg>
      );
    case 'bigbasket':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#689F38" />
          <path
            d="M8.5 13.5h15l-1.6 8.5a2.2 2.2 0 0 1-2.2 1.8h-7.4a2.2 2.2 0 0 1-2.2-1.8l-1.6-8.5Z"
            fill="#FFFFFF"
          />
          <path
            d="M12 13.5 14.5 8.5M20 13.5 17.5 8.5"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="13.5" cy="18.2" r="1.6" fill="#689F38" />
          <circle cx="18.5" cy="18.2" r="1.6" fill="#689F38" />
        </svg>
      );
  }
};

interface CategoryIconProps extends LucideProps {
  category?: string | null;
  title?: string | null;
}

/**
 * Lucide category icon, with automatic brand badge recognition for popular
 * Indian e-commerce & quick-commerce stores when `title` is provided.
 */
export const CategoryIcon: React.FC<CategoryIconProps> = ({ category, title, className, ...props }) => {
  const custom = matchCustomExpenseIcon(title);
  if (custom) {
    return (
      <img
        src={custom.imageUrl}
        alt=""
        className={`rounded-lg object-cover shrink-0 ${className || 'h-5 w-5'}`}
        aria-hidden="true"
      />
    );
  }
  const brand = detectExpenseBrand(title);
  if (brand) {
    return <BrandSvg brand={brand.id} className={className || 'h-5 w-5'} />;
  }
  const Icon = CATEGORY_ICON_MAP[String(category || 'other').toLowerCase()] || Receipt;
  return <Icon className={className} {...props} />;
};

export default CategoryIcon;
