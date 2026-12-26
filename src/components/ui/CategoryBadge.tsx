import type { CategoryColorKey } from '../../../shared/types.ts';
import { getCategoryTheme } from '../../lib/colors.ts';

interface CategoryBadgeProps {
  name: string;
  colorKey?: CategoryColorKey | null;
  size?: 'xs' | 'sm';
}

export function CategoryBadge({ name, colorKey, size = 'xs' }: CategoryBadgeProps) {
  const theme = getCategoryTheme(colorKey);
  const sizeClass = size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-2 py-0.5 text-[11px]';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap ${theme.bg} ${theme.text} ${theme.border} ${sizeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} />
      {name}
    </span>
  );
}
