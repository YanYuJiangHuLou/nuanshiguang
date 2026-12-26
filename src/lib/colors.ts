import type { CategoryColorKey } from '../../shared/types.ts';

export interface ColorTheme {
  label: string;
  bg: string;
  text: string;
  border: string;
  dot: string;
}

export const CATEGORY_COLOR_MAP: Record<CategoryColorKey, ColorTheme> = {
  terracotta: {
    label: '陶土暖橘',
    bg: 'bg-[#FBECE5]',
    text: 'text-[#A94E26]',
    border: 'border-[#F0CFC0]',
    dot: 'bg-[#D97745]',
  },
  amber: {
    label: '焦糖琥珀',
    bg: 'bg-[#FDF3E1]',
    text: 'text-[#9A6520]',
    border: 'border-[#F0DAB0]',
    dot: 'bg-[#C98A3B]',
  },
  sage: {
    label: '鼠尾草绿',
    bg: 'bg-[#EAF3ED]',
    text: 'text-[#3F6B56]',
    border: 'border-[#CBE0D3]',
    dot: 'bg-[#5D8A73]',
  },
  wheat: {
    label: '暖麦米棕',
    bg: 'bg-[#F5EFE2]',
    text: 'text-[#735F3E]',
    border: 'border-[#E2D5BC]',
    dot: 'bg-[#A68A5B]',
  },
  sky: {
    label: '雾霾晴蓝',
    bg: 'bg-[#E9F1F6]',
    text: 'text-[#3E667E]',
    border: 'border-[#CADCE8]',
    dot: 'bg-[#5B8BA8]',
  },
  berry: {
    label: '梅子柔粉',
    bg: 'bg-[#F9EBF0]',
    text: 'text-[#9B4563]',
    border: 'border-[#EACCD7]',
    dot: 'bg-[#C46687]',
  },
  lavender: {
    label: '淡紫灰',
    bg: 'bg-[#F1EEF8]',
    text: 'text-[#625285]',
    border: 'border-[#DDD5ED]',
    dot: 'bg-[#8B78B3]',
  },
  olive: {
    label: '橄榄苔绿',
    bg: 'bg-[#EFF2E4]',
    text: 'text-[#5A6732]',
    border: 'border-[#D7DFBA]',
    dot: 'bg-[#7F9148]',
  },
};

export const COLOR_OPTIONS: { key: CategoryColorKey; label: string; dot: string }[] = (
  Object.entries(CATEGORY_COLOR_MAP) as [CategoryColorKey, ColorTheme][]
).map(([key, theme]) => ({ key, label: theme.label, dot: theme.dot }));

export function getCategoryTheme(colorKey?: CategoryColorKey | null): ColorTheme {
  if (colorKey && CATEGORY_COLOR_MAP[colorKey]) {
    return CATEGORY_COLOR_MAP[colorKey];
  }
  return CATEGORY_COLOR_MAP.sage;
}
