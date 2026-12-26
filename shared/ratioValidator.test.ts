import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRuleRange, validateMealSlot, validateWeeklyMenu } from './ratioValidator.ts';
import type { Category, CategoryGroup, MealGroupRule, MealRule } from './types.ts';

const categories: Category[] = [
  { id: 1, name: '荤菜', color_key: 'terracotta', sort_order: 1 },
  { id: 2, name: '半荤', color_key: 'amber', sort_order: 2 },
  { id: 3, name: '素菜', color_key: 'sage', sort_order: 3 },
  { id: 4, name: '主食', color_key: 'wheat', sort_order: 4 },
  { id: 5, name: '水果', color_key: 'berry', sort_order: 5 },
];

const rules: MealRule[] = [
  { meal_type: 'lunch', category_id: 1, min_count: 1, max_count: 1 },
  { meal_type: 'lunch', category_id: 2, min_count: 0, max_count: 1 },
  { meal_type: 'lunch', category_id: 3, min_count: 1, max_count: 2 },
  { meal_type: 'lunch', category_id: 4, min_count: 1, max_count: null }, // 不设上限
  { meal_type: 'lunch', category_id: 5, min_count: 1, max_count: 1 },
];

test('formatRuleRange displays fixed, range, and unlimited cleanly', () => {
  assert.equal(formatRuleRange(1, 1), '1');
  assert.equal(formatRuleRange(1, 2), '1~2');
  assert.equal(formatRuleRange(0, null), '不限');
  assert.equal(formatRuleRange(1, null), '≥1');
});

test('valid meal slot passes including unlimited max_count', () => {
  const result = validateMealSlot(
    {
      day_of_week: 1,
      meal_type: 'lunch',
      is_special: false,
      dishes: [
        { category_id: 1 },
        { category_id: 3 },
        { category_id: 3 },
        { category_id: 4 },
        { category_id: 4 },
        { category_id: 4 }, // 主食无上限，3道应合法
        { category_id: 5 },
      ],
    },
    rules,
    categories
  );

  assert.equal(result.valid, true);
  assert.equal(result.status, 'ok');
  assert.equal(result.violations.length, 0);
});

test('detects both under and over violations accurately', () => {
  const result = validateMealSlot(
    {
      day_of_week: 2,
      meal_type: 'lunch',
      is_special: false,
      dishes: [
        { category_id: 1 },
        { category_id: 1 }, // 荤菜多1
        { category_id: 4 },
        { category_id: 5 },
        // 素菜缺1
      ],
    },
    rules,
    categories
  );

  assert.equal(result.valid, false);
  assert.equal(result.status, 'invalid');
  assert.equal(result.violations.length, 2);

  const meat = result.violations.find((v) => v.category_id === 1);
  const veg = result.violations.find((v) => v.category_id === 3);
  assert.equal(meat?.status, 'over');
  assert.equal(veg?.status, 'under');
  assert.match(result.summary, /周二午餐/);
  assert.match(result.summary, /荤菜多1/);
  assert.match(result.summary, /素菜缺1/);
});

test('special meal skips all ratio restrictions even when empty', () => {
  const result = validateMealSlot(
    {
      day_of_week: 5,
      meal_type: 'dinner',
      is_special: true,
      special_label: '暖冬火锅日',
      dishes: [],
    },
    rules,
    categories
  );

  assert.equal(result.valid, true);
  assert.equal(result.status, 'special');
  assert.equal(result.violations.length, 0);
  assert.match(result.summary, /暖冬火锅日/);
});

test('validateWeeklyMenu checks all 21 slots even if some are omitted', () => {
  const onlyBreakfastRules: MealRule[] = [
    { meal_type: 'breakfast', category_id: 4, min_count: 1, max_count: 1 },
  ];
  const slots = Array.from({ length: 7 }, (_, i) => ({
    day_of_week: i + 1,
    meal_type: 'breakfast' as const,
    is_special: false,
    dishes: i === 6 ? [] : [{ category_id: 4 }],
  }));

  const weekly = validateWeeklyMenu(slots, onlyBreakfastRules, categories);
  assert.equal(weekly.total_slots, 21);
  assert.equal(weekly.valid, false);
  assert.equal(weekly.invalid_count, 1);
  assert.equal(weekly.violations[0].day_of_week, 7);
  assert.equal(weekly.violations[0].meal_type, 'breakfast');
});

test('hot stir-fry group rule validates combined total alongside individual limits', () => {
  const hotGroups: CategoryGroup[] = [
    { id: 1, name: '热炒', sort_order: 1, category_ids: [1, 2, 3] },
  ];
  const flexRules: MealRule[] = [
    { meal_type: 'lunch', category_id: 1, min_count: 1, max_count: 2 },
    { meal_type: 'lunch', category_id: 2, min_count: 0, max_count: 2 },
    { meal_type: 'lunch', category_id: 3, min_count: 1, max_count: 2 },
  ];
  const groupRules: MealGroupRule[] = [
    { meal_type: 'lunch', group_id: 1, min_count: 3, max_count: 3 },
  ];

  // 单类都达标 (1荤, 0半荤, 1素)，但热炒合计 2 < 3
  const under = validateMealSlot(
    {
      day_of_week: 1,
      meal_type: 'lunch',
      is_special: false,
      dishes: [{ category_id: 1 }, { category_id: 3 }],
    },
    flexRules,
    categories,
    hotGroups,
    groupRules
  );
  assert.equal(under.valid, false);
  assert.equal(under.violations.length, 0);
  assert.equal(under.group_violations.length, 1);
  assert.equal(under.group_violations[0].group_name, '热炒');
  assert.equal(under.group_violations[0].status, 'under');
  assert.match(under.summary, /热炒缺1/);

  // 单类都达标 (2荤, 1半荤, 1素)，但热炒合计 4 > 3
  const over = validateMealSlot(
    {
      day_of_week: 1,
      meal_type: 'lunch',
      is_special: false,
      dishes: [{ category_id: 1 }, { category_id: 1 }, { category_id: 2 }, { category_id: 3 }],
    },
    flexRules,
    categories,
    hotGroups,
    groupRules
  );
  assert.equal(over.valid, false);
  assert.equal(over.group_violations[0].status, 'over');
  assert.match(over.summary, /热炒多1/);

  // 单类与热炒合计 3 均达标 (1荤, 1半荤, 1素)
  const ok = validateMealSlot(
    {
      day_of_week: 1,
      meal_type: 'lunch',
      is_special: false,
      dishes: [{ category_id: 1 }, { category_id: 2 }, { category_id: 3 }],
    },
    flexRules,
    categories,
    hotGroups,
    groupRules
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.group_details[0].actual, 3);
  assert.equal(ok.group_details[0].status, 'ok');

  // 特殊餐豁免热炒与所有单类限制
  const special = validateMealSlot(
    {
      day_of_week: 5,
      meal_type: 'lunch',
      is_special: true,
      special_label: '聚餐日',
      dishes: [],
    },
    flexRules,
    categories,
    hotGroups,
    groupRules
  );
  assert.equal(special.valid, true);
  assert.equal(special.group_details.length, 0);
  assert.equal(special.group_violations.length, 0);
});
