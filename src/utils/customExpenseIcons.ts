export interface CustomExpenseIcon {
  id: string;
  label: string;
  keywords: string[];
  imageUrl: string;
  createdAt: string;
}

const STORAGE_KEY = 'subtrack_custom_expense_icons';
export const CUSTOM_ICONS_EVENT = 'subtrack:custom-icons-updated';

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getCustomExpenseIcons(): CustomExpenseIcon[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomExpenseIcon =>
        Boolean(item && typeof item.id === 'string' && typeof item.label === 'string' && typeof item.imageUrl === 'string'),
    );
  } catch {
    return [];
  }
}

export function saveCustomExpenseIcons(icons: CustomExpenseIcon[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(icons));
    window.dispatchEvent(new CustomEvent(CUSTOM_ICONS_EVENT));
  } catch {
    throw new Error('Could not save custom icons (storage limit reached). Try a smaller icon image.');
  }
}

export function addCustomExpenseIcon(input: {
  label: string;
  keywords?: string[];
  imageUrl: string;
}): CustomExpenseIcon {
  const label = input.label.trim();
  const keywords = (input.keywords && input.keywords.length > 0 ? input.keywords : [label])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  const next: CustomExpenseIcon = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    keywords: Array.from(new Set(keywords)),
    imageUrl: input.imageUrl.trim(),
    createdAt: new Date().toISOString(),
  };
  const existing = getCustomExpenseIcons();
  saveCustomExpenseIcons([next, ...existing]);
  return next;
}

export function removeCustomExpenseIcon(id: string): CustomExpenseIcon[] {
  const next = getCustomExpenseIcons().filter((item) => item.id !== id);
  saveCustomExpenseIcons(next);
  return next;
}

export function matchCustomExpenseIcon(title?: string | null): CustomExpenseIcon | null {
  const text = String(title || '').trim();
  if (!text) return null;
  const icons = getCustomExpenseIcons();
  for (const icon of icons) {
    const terms = icon.keywords.length > 0 ? icon.keywords : [icon.label];
    for (const term of terms) {
      if (!term) continue;
      const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, 'i');
      if (pattern.test(text)) return icon;
    }
  }
  return null;
}

export async function resizeIconFileToDataUrl(file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Icon file must be 2 MB or smaller.');
  }
  if (file.type === 'image/svg+xml') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read SVG icon.'));
      reader.readAsDataURL(file);
    });
  }
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
    throw new Error('Please upload a PNG, JPG, WebP, or SVG icon file.');
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process icon image.'));
          return;
        }
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/webp', 0.9));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not load the selected image file.'));
    };
    img.src = url;
  });
}
