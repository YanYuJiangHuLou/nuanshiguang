import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  LayoutGrid,
  ThumbsUp,
  Meh,
  ThumbsDown,
  MessageSquare,
  Sparkles,
  UtensilsCrossed,
  Send,
  X,
} from 'lucide-react';
import {
  type Category,
  DAY_LABELS,
  DAY_SHORT_LABELS,
  MEAL_TYPE_LABELS,
  MEAL_TYPE_ORDER,
  type MealSlot,
  type MealType,
  type RatingScore,
  type SlotDish,
  type WeeklyMenu,
} from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { getSavedNickname, saveNickname } from '../../lib/clientIdentity.ts';
import {
  addDaysLocal,
  formatDateTimeShort,
  formatShortDate,
  formatWeekRangeLabel,
  getRelativeWeekBadge,
} from '../../lib/week.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';

interface WeeklyMenuViewProps {
  weekStart: string;
  todayWeekStart: string;
  todayDayOfWeek: number;
  categories: Category[];
  menu: WeeklyMenu | null;
  loading: boolean;
  onChangeWeek: (nextWeek: string) => void;
  onMenuDishUpdated: (
    mealSlotDishId: number,
    patch: Partial<
      Pick<
        SlotDish,
        'like_count' | 'ok_count' | 'dislike_count' | 'my_score' | 'my_comment' | 'comments'
      >
    >
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const MEAL_ICON_BG: Record<MealType, string> = {
  breakfast: 'bg-[#FDF2DE] text-[#B37525]',
  lunch: 'bg-[#FBECE5] text-[#C45E2E]',
  dinner: 'bg-[#E9F1F6] text-[#426E88]',
};

export function WeeklyMenuView({
  weekStart,
  todayWeekStart,
  todayDayOfWeek,
  categories,
  menu,
  loading,
  onChangeWeek,
  onMenuDishUpdated,
  onNotify,
}: WeeklyMenuViewProps) {
  const [selectedDay, setSelectedDay] = useState<number>(todayDayOfWeek);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [expandedDish, setExpandedDish] = useState<SlotDish | null>(null);
  const [commentText, setCommentText] = useState('');
  const [commentScore, setCommentScore] = useState<RatingScore>(1);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [nickname, setNickname] = useState(() => getSavedNickname());
  const [submitting, setSubmitting] = useState(false);
  const [ratingBusyId, setRatingBusyId] = useState<number | null>(null);

  useEffect(() => {
    if (weekStart === todayWeekStart) {
      setSelectedDay(todayDayOfWeek);
    } else {
      setSelectedDay(1);
    }
  }, [weekStart, todayWeekStart, todayDayOfWeek]);

  const weekBadge = getRelativeWeekBadge(weekStart, todayWeekStart);

  const slotMap = useMemo(() => {
    const map = new Map<string, MealSlot>();
    for (const s of menu?.slots ?? []) {
      map.set(`${s.day_of_week}-${s.meal_type}`, s);
    }
    return map;
  }, [menu]);

  const catOrderMap = useMemo(() => {
    const map = new Map<number, number>();
    categories.forEach((c, idx) => map.set(c.id, c.sort_order ?? idx));
    return map;
  }, [categories]);

  const handleQuickRate = async (dish: SlotDish, score: RatingScore) => {
    if (ratingBusyId === dish.meal_slot_dish_id) return;
    setRatingBusyId(dish.meal_slot_dish_id);
    try {
      const res = await api.submitRating({
        meal_slot_dish_id: dish.meal_slot_dish_id,
        score,
        comment: dish.my_comment,
        author_name: nickname,
        is_anonymous: isAnonymous || !nickname.trim(),
      });
      onMenuDishUpdated(dish.meal_slot_dish_id, {
        like_count: res.like_count,
        ok_count: res.ok_count,
        dislike_count: res.dislike_count,
        my_score: res.my_score,
        my_comment: res.my_comment,
        comments: res.comments,
      });
      if (expandedDish?.meal_slot_dish_id === dish.meal_slot_dish_id) {
        setExpandedDish({ ...dish, ...res });
      }
      const label = score === 1 ? '喜欢' : score === 0 ? '一般' : '需改进';
      onNotify('success', `已评价「${dish.name}」为${label}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '评价失败，请稍后重试');
    } finally {
      setRatingBusyId(null);
    }
  };

  const openCommentModal = (dish: SlotDish) => {
    setExpandedDish(dish);
    setCommentScore(dish.my_score ?? 1);
    setCommentText(dish.my_comment ?? '');
    if (!nickname.trim()) {
      setIsAnonymous(true);
    }
  };

  const handleSubmitComment = async () => {
    if (!expandedDish || submitting) return;
    setSubmitting(true);
    if (!isAnonymous && nickname.trim()) {
      saveNickname(nickname);
    }
    try {
      const res = await api.submitRating({
        meal_slot_dish_id: expandedDish.meal_slot_dish_id,
        score: commentScore,
        comment: commentText.trim(),
        author_name: nickname.trim(),
        is_anonymous: isAnonymous,
      });
      onMenuDishUpdated(expandedDish.meal_slot_dish_id, {
        like_count: res.like_count,
        ok_count: res.ok_count,
        dislike_count: res.dislike_count,
        my_score: res.my_score,
        my_comment: res.my_comment,
        comments: res.comments,
      });
      setExpandedDish((prev) => (prev ? { ...prev, ...res } : null));
      onNotify('success', '评价和短评已保存，谢谢反馈！');
      setExpandedDish(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const renderMealCard = (day: number, mealType: MealType) => {
    const slot = slotMap.get(`${day}-${mealType}`);
    const dishes = [...(slot?.dishes ?? [])].sort((a, b) => {
      const oa = catOrderMap.get(a.category_id) ?? 99;
      const ob = catOrderMap.get(b.category_id) ?? 99;
      return oa - ob || a.sort_order - b.sort_order;
    });

    return (
      <div key={`${day}-${mealType}`} className="warm-card p-4 md:p-5 flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl text-sm font-bold ${MEAL_ICON_BG[mealType]}`}
            >
              {mealType === 'breakfast' ? '早' : mealType === 'lunch' ? '午' : '晚'}
            </span>
            <div>
              <h3 className="text-base font-bold text-[#3B312B] leading-tight">
                {MEAL_TYPE_LABELS[mealType]}
              </h3>
              <p className="text-xs text-[#8D7F75]">
                {slot?.is_special ? '今日特别安排' : `${dishes.length} 道菜品`}
              </p>
            </div>
          </div>

          {slot?.is_special && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FDF0E1] border border-[#F0CFA8] px-2.5 py-1 text-xs font-semibold text-[#B86228]">
              <Sparkles className="h-3.5 w-3.5" />
              {slot.special_label || '特殊餐食'}
            </span>
          )}
        </div>

        {(slot?.is_special || slot?.note) && slot?.note && (
          <div className="rounded-xl bg-[#FCF5EC] border border-[#F1E2CF] px-3.5 py-2.5 text-sm text-[#6E5747] leading-relaxed">
            {slot.note}
          </div>
        )}

        {dishes.length === 0 ? (
          <div className="rounded-xl bg-[#F8F3EC] py-6 text-center text-sm text-[#9B8C81]">
            {slot?.is_special ? '特别安排详见上方说明' : '本餐暂未排菜'}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#F0E6DA]">
            {dishes.map((dish) => (
              <div key={dish.meal_slot_dish_id} className="py-3 first:pt-1 last:pb-0.5 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CategoryBadge name={dish.category_name} colorKey={dish.color_key} />
                      <span className="font-semibold text-[#3B312B] text-[15px]">{dish.name}</span>
                    </div>
                    {(dish.description || dish.tags) && (
                      <p className="mt-1 text-xs text-[#8A7B70] leading-relaxed">
                        {dish.description || dish.tags.split(',').filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                {/* 快捷评价条 */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={ratingBusyId === dish.meal_slot_dish_id}
                      onClick={() => handleQuickRate(dish, 1)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border transition cursor-pointer ${
                        dish.my_score === 1
                          ? 'bg-[#EAF3ED] border-[#5D8A73] text-[#35634D]'
                          : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6F6157] hover:bg-[#F2ECE3]'
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                      <span>喜欢</span>
                      {dish.like_count > 0 && <span className="font-semibold">{dish.like_count}</span>}
                    </button>

                    <button
                      type="button"
                      disabled={ratingBusyId === dish.meal_slot_dish_id}
                      onClick={() => handleQuickRate(dish, 0)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border transition cursor-pointer ${
                        dish.my_score === 0
                          ? 'bg-[#FDF4E4] border-[#C98A3B] text-[#8E5D1E]'
                          : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6F6157] hover:bg-[#F2ECE3]'
                      }`}
                    >
                      <Meh className="h-3.5 w-3.5" />
                      <span>一般</span>
                      {dish.ok_count > 0 && <span className="font-semibold">{dish.ok_count}</span>}
                    </button>

                    <button
                      type="button"
                      disabled={ratingBusyId === dish.meal_slot_dish_id}
                      onClick={() => handleQuickRate(dish, -1)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border transition cursor-pointer ${
                        dish.my_score === -1
                          ? 'bg-[#FBECEB] border-[#C75B5B] text-[#9A3A3A]'
                          : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6F6157] hover:bg-[#F2ECE3]'
                      }`}
                    >
                      <ThumbsDown className="h-3.5 w-3.5" />
                      <span>改进</span>
                      {dish.dislike_count > 0 && <span className="font-semibold">{dish.dislike_count}</span>}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCommentModal(dish)}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[#7B6C62] hover:bg-[#F3ECE2] transition cursor-pointer shrink-0"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>{dish.comments.length > 0 ? `${dish.comments.length}条短评` : '短评'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* 顶部周切换栏 */}
      <div className="warm-card p-3.5 md:p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeWeek(addDaysLocal(weekStart, -7))}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4EDE3] text-[#5B4D44] hover:bg-[#ECE2D5] transition cursor-pointer"
            aria-label="上一周"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="text-center min-w-0 flex-1">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="text-base md:text-lg font-bold text-[#3B312B]">
                {formatWeekRangeLabel(weekStart)}
              </span>
              {weekBadge && (
                <span className="rounded-full bg-[#FBEEE6] border border-[#F0D1BF] px-2 py-0.5 text-xs font-semibold text-[#C66130]">
                  {weekBadge}
                </span>
              )}
            </div>
            {menu?.title && (
              <p className="text-xs md:text-sm text-[#7B6B60] mt-0.5 truncate">{menu.title}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onChangeWeek(addDaysLocal(weekStart, 7))}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4EDE3] text-[#5B4D44] hover:bg-[#ECE2D5] transition cursor-pointer"
            aria-label="下一周"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-[#F3ECE2] p-1">
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                viewMode === 'day' ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#7A6B60]'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              按天看
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                viewMode === 'week' ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#7A6B60]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              整周总览
            </button>
          </div>

          {weekStart !== todayWeekStart && (
            <button
              type="button"
              onClick={() => onChangeWeek(todayWeekStart)}
              className="text-xs font-semibold text-[#D97745] hover:underline cursor-pointer"
            >
              回到本周
            </button>
          )}
        </div>

        {/* 厨房公告 */}
        {menu?.note && (
          <div className="rounded-xl bg-[#FDF4E7] border border-[#F2DFC4] px-3.5 py-2.5 text-sm text-[#6B5442] leading-relaxed">
            <span className="font-semibold text-[#C26A33]">厨房贴士：</span>
            {menu.note}
          </div>
        )}
      </div>

      {loading ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">
          正在加载本周美味食谱…
        </div>
      ) : !menu ? (
        <div className="warm-card p-10 md:p-14 text-center flex flex-col items-center gap-3">
          <div className="h-14 w-14 rounded-2xl bg-[#F5ECE0] flex items-center justify-center text-[#C98A5F]">
            <UtensilsCrossed className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-[#3B312B]">这一周的食谱还在精心筹备中</h3>
          <p className="text-sm text-[#87786E] max-w-sm">
            管理员发布后会立即在这里展示。可以先去「许愿池」写下你想吃的菜哦～
          </p>
          {weekStart !== todayWeekStart && (
            <button
              type="button"
              onClick={() => onChangeWeek(todayWeekStart)}
              className="warm-btn-secondary text-sm mt-1"
            >
              查看本周食谱
            </button>
          )}
        </div>
      ) : viewMode === 'day' ? (
        <>
          {/* 星期选择条 */}
          <div className="grid grid-cols-7 gap-1.5 md:gap-2">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => {
              const dateStr = addDaysLocal(weekStart, day - 1);
              const isToday = weekStart === todayWeekStart && day === todayDayOfWeek;
              const isSelected = selectedDay === day;
              const hasSpecial = MEAL_TYPE_ORDER.some((mt) => slotMap.get(`${day}-${mt}`)?.is_special);

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`relative rounded-2xl py-2.5 px-1 flex flex-col items-center gap-0.5 border transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#D97745] text-white border-[#D97745] shadow-md shadow-[#D97745]/20'
                      : 'bg-[#FFFDF9] text-[#4E423A] border-[#EADFD1] hover:bg-[#F7F0E6]'
                  }`}
                >
                  <span className={`text-[11px] font-medium ${isSelected ? 'text-white/90' : 'text-[#8D7F75]'}`}>
                    周{DAY_SHORT_LABELS[day]}
                  </span>
                  <span className="text-xs md:text-sm font-bold">{formatShortDate(dateStr)}</span>
                  {isToday && (
                    <span
                      className={`text-[10px] font-semibold leading-none ${
                        isSelected ? 'text-white/95' : 'text-[#D97745]'
                      }`}
                    >
                      今天
                    </span>
                  )}
                  {hasSpecial && (
                    <span
                      className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-[#FFE7B3]' : 'bg-[#D97745]'
                      }`}
                      title="当日有特殊餐食"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {MEAL_TYPE_ORDER.map((mealType) => renderMealCard(selectedDay, mealType))}
          </div>
        </>
      ) : (
        /* 整周总览 */
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => {
            const dateStr = addDaysLocal(weekStart, day - 1);
            const isToday = weekStart === todayWeekStart && day === todayDayOfWeek;
            return (
              <div key={day} className="warm-card p-4">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#F0E6DA]">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-[#3B312B]">{DAY_LABELS[day]}</span>
                    <span className="text-xs text-[#8D7F75]">{formatShortDate(dateStr)}</span>
                    {isToday && (
                      <span className="rounded-full bg-[#FBEEE6] px-2 py-0.5 text-[11px] font-semibold text-[#D97745]">
                        今天
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDay(day);
                      setViewMode('day');
                    }}
                    className="text-xs font-medium text-[#D97745] hover:underline cursor-pointer"
                  >
                    去评价
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {MEAL_TYPE_ORDER.map((mt) => {
                    const slot = slotMap.get(`${day}-${mt}`);
                    return (
                      <div key={mt} className="rounded-xl bg-[#FAF6F0] border border-[#EDE3D6] p-3">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-bold text-[#5A4B42]">{MEAL_TYPE_LABELS[mt]}</span>
                          {slot?.is_special && (
                            <span className="rounded-full bg-[#FDF0E1] px-2 py-0.5 text-[10px] font-semibold text-[#B86228]">
                              {slot.special_label || '特殊餐'}
                            </span>
                          )}
                        </div>
                        {slot?.is_special && slot.note ? (
                          <p className="text-xs text-[#7B6251] leading-relaxed mb-1.5">{slot.note}</p>
                        ) : null}
                        <div className="flex flex-wrap gap-1.5">
                          {(slot?.dishes ?? []).length === 0 ? (
                            <span className="text-xs text-[#A3958B]">—</span>
                          ) : (
                            slot!.dishes.map((d) => (
                              <span
                                key={d.meal_slot_dish_id}
                                className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#EAE0D3] px-2 py-0.5 text-xs text-[#3B312B]"
                              >
                                <span className="text-[10px] text-[#9A8B80]">{d.category_name}</span>
                                {d.name}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 菜品短评弹窗 */}
      {expandedDish && (
        <div
          className="fixed inset-0 z-40 bg-[#2C231D]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setExpandedDish(null)}
        >
          <div
            className="w-full md:max-w-lg rounded-t-3xl md:rounded-3xl bg-[#FFFDF9] border border-[#EADFD1] shadow-2xl max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#F0E6DA]">
              <div className="flex items-center gap-2 min-w-0">
                <CategoryBadge name={expandedDish.category_name} colorKey={expandedDish.color_key} size="sm" />
                <h3 className="text-lg font-bold text-[#3B312B] truncate">{expandedDish.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setExpandedDish(null)}
                className="rounded-xl p-1.5 text-[#8A7B70] hover:bg-[#F3ECE2] cursor-pointer"
                aria-label="关闭"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {/* 打分 */}
              <div>
                <p className="text-xs font-semibold text-[#7A6B60] mb-2">你觉得这道菜怎么样？</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { score: 1 as RatingScore, label: '喜欢', icon: ThumbsUp, active: 'bg-[#EAF3ED] border-[#5D8A73] text-[#35634D]' },
                    { score: 0 as RatingScore, label: '一般', icon: Meh, active: 'bg-[#FDF4E4] border-[#C98A3B] text-[#8E5D1E]' },
                    { score: -1 as RatingScore, label: '需改进', icon: ThumbsDown, active: 'bg-[#FBECEB] border-[#C75B5B] text-[#9A3A3A]' },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const selected = commentScore === opt.score;
                    return (
                      <button
                        key={opt.score}
                        type="button"
                        onClick={() => setCommentScore(opt.score)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 border text-sm font-semibold transition cursor-pointer ${
                          selected
                            ? opt.active
                            : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6B5D53] hover:bg-[#F3ECE2]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 短评输入 */}
              <div>
                <label className="block text-xs font-semibold text-[#7A6B60] mb-1.5">
                  写一句短评（选填，大家都能看到）
                </label>
                <textarea
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  maxLength={200}
                  rows={3}
                  placeholder="比如：咸淡刚刚好 / 下次希望能再烂糊一点 / 超下饭…"
                  className="warm-input resize-none"
                />
              </div>

              {/* 昵称与匿名 */}
              <div className="flex items-center gap-3 flex-wrap">
                <label className="inline-flex items-center gap-2 text-sm text-[#5A4B42] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#D97745]"
                  />
                  匿名评价
                </label>
                {!isAnonymous && (
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="填个昵称（会记住）"
                    maxLength={20}
                    className="warm-input flex-1 min-w-[140px] py-1.5 text-sm"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitComment}
                className="warm-btn-primary w-full py-2.5"
              >
                <Send className="h-4 w-4" />
                {submitting ? '正在保存…' : '保存我的评价'}
              </button>

              {/* 公开短评列表 */}
              <div className="pt-2 border-t border-[#F0E6DA]">
                <h4 className="text-xs font-semibold text-[#7A6B60] mb-2.5">
                  大家的短评（{expandedDish.comments.length}）
                </h4>
                {expandedDish.comments.length === 0 ? (
                  <p className="text-sm text-[#9B8C81] py-3 text-center">还没有短评，来抢沙发吧～</p>
                ) : (
                  <div className="space-y-2">
                    {expandedDish.comments.map((cm) => (
                      <div key={cm.id} className="rounded-xl bg-[#FAF6F0] border border-[#EDE3D6] p-3">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#8A7B70] mb-1">
                          <span className="font-semibold text-[#52443B]">{cm.author_name}</span>
                          <span>
                            {cm.score === 1 ? '👍 喜欢' : cm.score === 0 ? '😐 一般' : '👎 改进'} ·{' '}
                            {formatDateTimeShort(cm.updated_at)}
                          </span>
                        </div>
                        <p className="text-sm text-[#3B312B] leading-relaxed">{cm.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
