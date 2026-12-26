import {
  type Category,
  type CategoryGroup,
  type CategoryRatioDetail,
  DAY_LABELS,
  type GroupRatioDetail,
  MEAL_TYPE_LABELS,
  MEAL_TYPE_ORDER,
  type MealGroupRule,
  type MealRule,
  type MealSlotValidation,
  type MealType,
  type WeeklyMenuValidation,
} from './types.ts';

export interface ValidatableSlotDish {
  category_id: number;
}

export interface ValidatableMealSlot {
  day_of_week: number;
  meal_type: MealType;
  is_special: boolean;
  special_label?: string;
  dishes: ValidatableSlotDish[];
}

export function formatRuleRange(min: number, max: number | null): string {
  if (max === null) {
    return min === 0 ? '不限' : `≥${min}`;
  }
  if (min === max) {
    return `${min}`;
  }
  return `${min}~${max}`;
}

export function validateMealSlot(
  slot: ValidatableMealSlot,
  rules: MealRule[],
  categories: Category[],
  groups: CategoryGroup[] = [],
  groupRules: MealGroupRule[] = []
): MealSlotValidation {
  if (slot.is_special) {
    const label = slot.special_label?.trim();
    return {
      day_of_week: slot.day_of_week,
      meal_type: slot.meal_type,
      valid: true,
      status: 'special',
      details: [],
      violations: [],
      group_details: [],
      group_violations: [],
      summary: label ? `特殊餐食（${label}）· 无配比限制` : '特殊餐食 · 无配比限制',
    };
  }

  const ruleMap = new Map<number, MealRule>();
  for (const r of rules) {
    if (r.meal_type === slot.meal_type) {
      ruleMap.set(r.category_id, r);
    }
  }

  const countMap = new Map<number, number>();
  for (const d of slot.dishes) {
    countMap.set(d.category_id, (countMap.get(d.category_id) ?? 0) + 1);
  }

  const sortedCategories = [...categories].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const details: CategoryRatioDetail[] = [];

  for (const cat of sortedCategories) {
    const rule = ruleMap.get(cat.id);
    const min = rule ? rule.min_count : 0;
    const max = rule ? rule.max_count : null;
    const actual = countMap.get(cat.id) ?? 0;

    let status: 'ok' | 'under' | 'over' = 'ok';
    let message = '达标';

    if (actual < min) {
      status = 'under';
      message = `少 ${min - actual} 道（要求 ${formatRuleRange(min, max)} 道）`;
    } else if (max !== null && actual > max) {
      status = 'over';
      message = `多 ${actual - max} 道（要求 ${formatRuleRange(min, max)} 道）`;
    }

    details.push({
      category_id: cat.id,
      category_name: cat.name,
      color_key: cat.color_key,
      actual,
      min_count: min,
      max_count: max,
      status,
      message,
    });
  }

  // 组合分组校验（如：热炒 = 荤菜 + 半荤 + 素菜）
  const groupRuleMap = new Map<number, MealGroupRule>();
  for (const gr of groupRules) {
    if (gr.meal_type === slot.meal_type) {
      groupRuleMap.set(gr.group_id, gr);
    }
  }

  const sortedGroups = [...groups].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const group_details: GroupRatioDetail[] = [];

  for (const grp of sortedGroups) {
    const gRule = groupRuleMap.get(grp.id);
    const min = gRule ? gRule.min_count : 0;
    const max = gRule ? gRule.max_count : null;
    const memberSet = new Set(grp.category_ids);
    let actual = 0;
    for (const d of slot.dishes) {
      if (memberSet.has(d.category_id)) {
        actual++;
      }
    }

    let status: 'ok' | 'under' | 'over' = 'ok';
    let message = '达标';

    if (actual < min) {
      status = 'under';
      message = `少 ${min - actual} 道（要求 ${formatRuleRange(min, max)} 道）`;
    } else if (max !== null && actual > max) {
      status = 'over';
      message = `多 ${actual - max} 道（要求 ${formatRuleRange(min, max)} 道）`;
    }

    group_details.push({
      group_id: grp.id,
      group_name: grp.name,
      category_ids: grp.category_ids,
      actual,
      min_count: min,
      max_count: max,
      status,
      message,
    });
  }

  const violations = details.filter((d) => d.status !== 'ok');
  const group_violations = group_details.filter((g) => g.status !== 'ok');
  const valid = violations.length === 0 && group_violations.length === 0;
  const dayLabel = DAY_LABELS[slot.day_of_week] ?? `第${slot.day_of_week}天`;
  const mealLabel = MEAL_TYPE_LABELS[slot.meal_type];

  const summaryParts = [
    ...group_violations.map(
      (g) => `${g.group_name}${g.status === 'under' ? `缺${g.min_count - g.actual}` : `多${g.actual - (g.max_count ?? 0)}`}`
    ),
    ...violations.map(
      (v) => `${v.category_name}${v.status === 'under' ? `缺${v.min_count - v.actual}` : `多${v.actual - (v.max_count ?? 0)}`}`
    ),
  ];

  const summary = valid
    ? `${dayLabel}${mealLabel} 配比达标`
    : `${dayLabel}${mealLabel}：${summaryParts.join('、')}`;

  return {
    day_of_week: slot.day_of_week,
    meal_type: slot.meal_type,
    valid,
    status: valid ? 'ok' : 'invalid',
    details,
    violations,
    group_details,
    group_violations,
    summary,
  };
}

export function validateWeeklyMenu(
  slots: ValidatableMealSlot[],
  rules: MealRule[],
  categories: Category[],
  groups: CategoryGroup[] = [],
  groupRules: MealGroupRule[] = []
): WeeklyMenuValidation {
  const slotMap = new Map<string, ValidatableMealSlot>();
  for (const s of slots) {
    slotMap.set(`${s.day_of_week}-${s.meal_type}`, s);
  }

  const validated: MealSlotValidation[] = [];
  for (let day = 1; day <= 7; day++) {
    for (const mealType of MEAL_TYPE_ORDER) {
      const slot = slotMap.get(`${day}-${mealType}`) ?? {
        day_of_week: day,
        meal_type: mealType,
        is_special: false,
        special_label: '',
        dishes: [],
      };
      validated.push(validateMealSlot(slot, rules, categories, groups, groupRules));
    }
  }

  const violations = validated.filter((v) => !v.valid);
  const specialCount = validated.filter((v) => v.status === 'special').length;

  return {
    valid: violations.length === 0,
    total_slots: validated.length,
    invalid_count: violations.length,
    special_count: specialCount,
    slots: validated,
    violations,
  };
}
