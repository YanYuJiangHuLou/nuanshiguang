export type MealType = 'breakfast' | 'lunch' | 'dinner';

export type CategoryColorKey =
  | 'terracotta'
  | 'amber'
  | 'sage'
  | 'wheat'
  | 'sky'
  | 'berry'
  | 'lavender'
  | 'olive';

export type MenuStatus = 'draft' | 'published';

export type WishStatus = 'open' | 'adopted' | 'declined';

export type FeedbackStatus = 'open' | 'resolved';

export type RatingScore = -1 | 0 | 1;

export interface Category {
  id: number;
  name: string;
  color_key: CategoryColorKey;
  sort_order: number;
  created_at?: string;
}

export interface MealRule {
  id?: number;
  meal_type: MealType;
  category_id: number;
  min_count: number;
  max_count: number | null;
}

export interface CategoryGroup {
  id: number;
  name: string;
  sort_order: number;
  category_ids: number[];
}

export interface MealGroupRule {
  id?: number;
  meal_type: MealType;
  group_id: number;
  min_count: number;
  max_count: number | null;
}

export interface Dish {
  id: number;
  name: string;
  category_id: number;
  category_name?: string;
  color_key?: CategoryColorKey;
  tags: string;
  description: string;
  is_archived: number;
  created_at?: string;
  like_count?: number;
  ok_count?: number;
  dislike_count?: number;
  total_ratings?: number;
}

export interface DishComment {
  id: number;
  score: RatingScore;
  comment: string;
  author_name: string;
  is_anonymous: number;
  created_at: string;
  updated_at: string;
}

export interface SlotDish {
  meal_slot_dish_id: number;
  dish_id: number;
  name: string;
  category_id: number;
  category_name: string;
  color_key: CategoryColorKey;
  tags: string;
  description: string;
  sort_order: number;
  like_count: number;
  ok_count: number;
  dislike_count: number;
  my_score: RatingScore | null;
  my_comment: string;
  comments: DishComment[];
}

export interface MealSlot {
  id?: number;
  day_of_week: number; // 1..7 (周一..周日)
  meal_type: MealType;
  is_special: boolean;
  special_label: string;
  note: string;
  dishes: SlotDish[];
}

export interface WeeklyMenu {
  id: number | null;
  week_start: string;
  title: string;
  status: MenuStatus;
  note: string;
  published_at: string | null;
  updated_at: string | null;
  slots: MealSlot[];
}

export interface CategoryRatioDetail {
  category_id: number;
  category_name: string;
  color_key: CategoryColorKey;
  actual: number;
  min_count: number;
  max_count: number | null;
  status: 'ok' | 'under' | 'over';
  message: string;
}

export interface GroupRatioDetail {
  group_id: number;
  group_name: string;
  category_ids: number[];
  actual: number;
  min_count: number;
  max_count: number | null;
  status: 'ok' | 'under' | 'over';
  message: string;
}

export interface MealSlotValidation {
  day_of_week: number;
  meal_type: MealType;
  valid: boolean;
  status: 'ok' | 'special' | 'invalid';
  details: CategoryRatioDetail[];
  violations: CategoryRatioDetail[];
  group_details: GroupRatioDetail[];
  group_violations: GroupRatioDetail[];
  summary: string;
}

export interface WeeklyMenuValidation {
  valid: boolean;
  total_slots: number;
  invalid_count: number;
  special_count: number;
  slots: MealSlotValidation[];
  violations: MealSlotValidation[];
}

export interface Wish {
  id: number;
  dish_name: string;
  category_id: number | null;
  category_name: string | null;
  color_key: CategoryColorKey | null;
  reason: string;
  author_name: string;
  is_anonymous: number;
  status: WishStatus;
  admin_note: string;
  target_week: string;
  vote_count: number;
  voted_by_me: boolean;
  created_at: string;
}

export interface Feedback {
  id: number;
  week_start: string;
  topic: string;
  content: string;
  author_name: string;
  is_anonymous: number;
  status: FeedbackStatus;
  admin_reply: string;
  replied_at: string | null;
  created_at: string;
}

export interface BootstrapResponse {
  week_start: string;
  today_week_start: string;
  today_day_of_week: number;
  categories: Category[];
  rules: MealRule[];
  category_groups: CategoryGroup[];
  group_rules: MealGroupRule[];
  menu: WeeklyMenu | null;
  published_weeks: { week_start: string; title: string; published_at: string | null }[];
}

export interface DishAnalyticsItem {
  dish_id: number;
  name: string;
  category_id: number;
  category_name: string;
  color_key: CategoryColorKey;
  like_count: number;
  ok_count: number;
  dislike_count: number;
  total_ratings: number;
  score_rate: number; // 好评占比 0..100
  recent_comments: {
    score: RatingScore;
    comment: string;
    author_name: string;
    is_anonymous: number;
    week_start: string;
    created_at: string;
  }[];
}

export interface AnalyticsResponse {
  range: 'week' | '4weeks';
  week_start: string;
  since_week: string;
  summary: {
    total_ratings: number;
    like_count: number;
    ok_count: number;
    dislike_count: number;
    open_wishes: number;
    open_feedbacks: number;
  };
  top_liked: DishAnalyticsItem[];
  top_disliked: DishAnalyticsItem[];
  top_wishes: Wish[];
  recent_feedbacks: Feedback[];
}

export interface AdminMenuDraftSlotInput {
  day_of_week: number;
  meal_type: MealType;
  is_special: boolean;
  special_label: string;
  note: string;
  dish_ids: number[];
}

export interface AdminMenuDraftInput {
  title: string;
  note: string;
  slots: AdminMenuDraftSlotInput[];
}

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

export const MEAL_TYPE_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner'];

export const DAY_LABELS: Record<number, string> = {
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
  7: '周日',
};

export const DAY_SHORT_LABELS: Record<number, string> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '日',
};

export const FEEDBACK_TOPICS = ['口味', '分量', '搭配', '食材卫生', '其他'] as const;
