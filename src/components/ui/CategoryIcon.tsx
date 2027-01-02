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

interface CategoryIconProps extends LucideProps {
  category?: string | null;
}

/**
 * Lucide category icon. The old Material Symbols font was rendering icon
 * names such as "utensils" as huge overflow text because those ligatures
 * do not exist in that font.
 */
export const CategoryIcon: React.FC<CategoryIconProps> = ({ category, ...props }) => {
  const Icon = CATEGORY_ICON_MAP[String(category || 'other').toLowerCase()] || Receipt;
  return <Icon {...props} />;
};

export default CategoryIcon;
