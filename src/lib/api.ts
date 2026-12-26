import type {
  AdminMenuDraftInput,
  AnalyticsResponse,
  BootstrapResponse,
  Category,
  CategoryColorKey,
  Dish,
  DishComment,
  Feedback,
  MealRule,
  RatingScore,
  WeeklyMenu,
  WeeklyMenuValidation,
  Wish,
} from '../../shared/types.ts';
import { getClientId } from './clientIdentity.ts';

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Client-Id', getClientId());
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (data as { error?: string })?.error || `请求失败（${res.status}）`;
    throw new ApiError(errMsg, res.status, data);
  }
  return data as T;
}

export const api = {
  bootstrap(week?: string): Promise<BootstrapResponse> {
    const qs = week ? `?week=${encodeURIComponent(week)}` : '';
    return request<BootstrapResponse>(`/api/bootstrap${qs}`);
  },

  submitRating(payload: {
    meal_slot_dish_id: number;
    score: RatingScore;
    comment?: string;
    author_name?: string;
    is_anonymous?: boolean;
  }): Promise<{
    ok: true;
    meal_slot_dish_id: number;
    like_count: number;
    ok_count: number;
    dislike_count: number;
    my_score: RatingScore | null;
    my_comment: string;
    comments: DishComment[];
  }> {
    return request('/api/ratings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getWishes(status?: string): Promise<{ wishes: Wish[] }> {
    const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/api/wishes${qs}`);
  },

  createWish(payload: {
    dish_name: string;
    category_id: number | null;
    reason: string;
    author_name: string;
    is_anonymous: boolean;
    target_week?: string;
  }): Promise<{ ok: true; id: number; wishes: Wish[] }> {
    return request('/api/wishes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleWishVote(wishId: number): Promise<{ ok: true; wish_id: number; voted_by_me: boolean; vote_count: number }> {
    return request(`/api/wishes/${wishId}/vote`, {
      method: 'POST',
    });
  },

  getFeedbacks(params?: { status?: string; topic?: string }): Promise<{ feedbacks: Feedback[] }> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.topic && params.topic !== '全部') sp.set('topic', params.topic);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return request(`/api/feedbacks${qs}`);
  },

  createFeedback(payload: {
    week_start: string;
    topic: string;
    content: string;
    author_name: string;
    is_anonymous: boolean;
  }): Promise<{ ok: true; feedback: Feedback | null }> {
    return request('/api/feedbacks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  authMe(): Promise<{ isAdmin: boolean }> {
    return request('/api/auth/me');
  },

  login(passcode: string): Promise<{ ok: true; isAdmin: boolean }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  logout(): Promise<{ ok: true; isAdmin: boolean }> {
    return request('/api/auth/logout', { method: 'POST' });
  },

  getAdminMenu(weekStart: string): Promise<{
    menu: WeeklyMenu;
    validation: WeeklyMenuValidation;
    categories: Category[];
    rules: MealRule[];
  }> {
    return request(`/api/admin/menus/${weekStart}`);
  },

  saveAdminMenuDraft(
    weekStart: string,
    payload: AdminMenuDraftInput
  ): Promise<{ ok: true; menu: WeeklyMenu; validation: WeeklyMenuValidation | null }> {
    return request(`/api/admin/menus/${weekStart}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  publishMenu(weekStart: string): Promise<{ ok: true; menu: WeeklyMenu; validation: WeeklyMenuValidation }> {
    return request(`/api/admin/menus/${weekStart}/publish`, {
      method: 'POST',
    });
  },

  unpublishMenu(weekStart: string): Promise<{ ok: true; menu: WeeklyMenu }> {
    return request(`/api/admin/menus/${weekStart}/unpublish`, {
      method: 'POST',
    });
  },

  copyMenuFrom(
    targetWeek: string,
    sourceWeek?: string
  ): Promise<{ ok: true; source_week: string; menu: WeeklyMenu; validation: WeeklyMenuValidation | null }> {
    return request(`/api/admin/menus/${targetWeek}/copy-from`, {
      method: 'POST',
      body: JSON.stringify(sourceWeek ? { source_week: sourceWeek } : {}),
    });
  },

  getDishes(includeArchived = false): Promise<{ dishes: Dish[] }> {
    return request(`/api/admin/dishes${includeArchived ? '?includeArchived=1' : ''}`);
  },

  createDish(payload: {
    name: string;
    category_id: number;
    tags: string;
    description: string;
  }): Promise<{ ok: true; dish: Dish }> {
    return request('/api/admin/dishes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateDish(
    id: number,
    payload: {
      name: string;
      category_id: number;
      tags: string;
      description: string;
      is_archived?: number;
    }
  ): Promise<{ ok: true; dish: Dish }> {
    return request(`/api/admin/dishes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteDish(id: number): Promise<{ ok: true; archived: boolean; message: string }> {
    return request(`/api/admin/dishes/${id}`, { method: 'DELETE' });
  },

  createCategory(payload: {
    name: string;
    color_key: CategoryColorKey;
    sort_order?: number;
  }): Promise<{ ok: true; id: number; categories: Category[]; rules: MealRule[] }> {
    return request('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCategory(
    id: number,
    payload: { name: string; color_key: CategoryColorKey; sort_order: number }
  ): Promise<{ ok: true; categories: Category[] }> {
    return request(`/api/admin/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteCategory(id: number): Promise<{ ok: true; categories: Category[]; rules: MealRule[] }> {
    return request(`/api/admin/categories/${id}`, { method: 'DELETE' });
  },

  saveRules(rules: MealRule[]): Promise<{ ok: true; rules: MealRule[] }> {
    return request('/api/admin/rules', {
      method: 'PUT',
      body: JSON.stringify({ rules }),
    });
  },

  getPasscodeStatus(): Promise<{ is_custom: boolean; updated_at: string | null }> {
    return request('/api/admin/passcode');
  },

  changePasscode(payload: {
    current_passcode: string;
    new_passcode: string;
  }): Promise<{ ok: true; is_custom: boolean; updated_at: string | null }> {
    return request('/api/admin/passcode', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getAnalytics(range: 'week' | '4weeks', weekStart: string): Promise<AnalyticsResponse> {
    return request(`/api/admin/analytics?range=${range}&week=${encodeURIComponent(weekStart)}`);
  },

  updateWish(
    id: number,
    payload: { status: 'open' | 'adopted' | 'declined'; admin_note: string; addToDishes?: boolean; category_id?: number }
  ): Promise<{ ok: true; id: number; status: string; admin_note: string; addedDish: unknown }> {
    return request(`/api/admin/wishes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateFeedback(
    id: number,
    payload: { status: 'open' | 'resolved'; admin_reply: string }
  ): Promise<{ ok: true; feedback: Feedback | null }> {
    return request(`/api/admin/feedbacks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};
