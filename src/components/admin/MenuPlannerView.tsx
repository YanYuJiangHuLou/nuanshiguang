import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Save,
  Send,
  Sparkles,
  Plus,
  X,
  AlertTriangle,
  CheckCircle2,
  EyeOff,
} from 'lucide-react';
import { formatRuleRange, validateMealSlot, validateWeeklyMenu } from '../../../shared/ratioValidator.ts';
import {
  type Category,
  type CategoryGroup,
  DAY_LABELS,
  DAY_SHORT_LABELS,
  type Dish,
  MEAL_TYPE_LABELS,
  MEAL_TYPE_ORDER,
  type MealGroupRule,
  type MealRule,
  type MealSlot,
  type MealType,
  type SlotDish,
  type WeeklyMenu,
} from '../../../shared/types.ts';
import { api, ApiError } from '../../lib/api.ts';
import { addDaysLocal, formatShortDate, formatWeekRangeLabel, getRelativeWeekBadge } from '../../lib/week.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';
import { DishPickerModal } from './DishPickerModal.tsx';

interface MenuPlannerViewProps {
  initialWeek: string;
  todayWeekStart: string;
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function MenuPlannerView({
  initialWeek,
  todayWeekStart,
  onDataChanged,
  onNotify,
}: MenuPlannerViewProps) {
  const [weekStart, setWeekStart] = useState(initialWeek);
  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<MealRule[]>([]);
  const [categoryGroups, setCategoryGroups] = useState<CategoryGroup[]>([]);
  const [groupRules, setGroupRules] = useState<MealGroupRule[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [menu, setMenu] = useState<WeeklyMenu | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [selectedDay, setSelectedDay] = useState(1);
  const [pickerTarget, setPickerTarget] = useState<{ day: number; mealType: MealType } | null>(null);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [publishErrors, setPublishErrors] = useState<{ key: string; summary: string }[]>([]);

  const loadPlannerData = async (targetWeek: string) => {
    setLoading(true);
    setPublishErrors([]);
    try {
      const [menuRes, dishRes] = await Promise.all([
        api.getAdminMenu(targetWeek),
        api.getDishes(false),
      ]);
      setMenu(menuRes.menu);
      setCategories(menuRes.categories);
      setRules(menuRes.rules);
      setCategoryGroups(menuRes.category_groups ?? []);
      setGroupRules(menuRes.group_rules ?? []);
      setDishes(dishRes.dishes);
      setDirty(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '加载排菜数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlannerData(weekStart);
  }, [weekStart]);

  const weeklyValidation = useMemo(() => {
    if (!menu) return null;
    return validateWeeklyMenu(menu.slots, rules, categories, categoryGroups, groupRules);
  }, [menu, rules, categories, categoryGroups, groupRules]);

  const slotMap = useMemo(() => {
    const map = new Map<string, MealSlot>();
    for (const s of menu?.slots ?? []) {
      map.set(`${s.day_of_week}-${s.meal_type}`, s);
    }
    return map;
  }, [menu]);

  const updateSlot = (day: number, mealType: MealType, updater: (slot: MealSlot) => MealSlot) => {
    setMenu((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        slots: prev.slots.map((s) =>
          s.day_of_week === day && s.meal_type === mealType ? updater(s) : s
        ),
      };
    });
    setDirty(true);
    setPublishErrors((prev) => prev.filter((e) => e.key !== `${day}-${mealType}`));
  };

  const handleToggleDish = (dish: Dish) => {
    if (!pickerTarget) return;
    const { day, mealType } = pickerTarget;
    updateSlot(day, mealType, (slot) => {
      const exists = slot.dishes.some((d) => d.dish_id === dish.id);
      if (exists) {
        return { ...slot, dishes: slot.dishes.filter((d) => d.dish_id !== dish.id) };
      }
      const cat = categories.find((c) => c.id === dish.category_id);
      const newSlotDish: SlotDish = {
        meal_slot_dish_id: -Date.now() - dish.id,
        dish_id: dish.id,
        name: dish.name,
        category_id: dish.category_id,
        category_name: dish.category_name ?? cat?.name ?? '',
        color_key: dish.color_key ?? cat?.color_key ?? 'sage',
        tags: dish.tags ?? '',
        description: dish.description ?? '',
        sort_order: slot.dishes.length + 1,
        like_count: 0,
        ok_count: 0,
        dislike_count: 0,
        my_score: null,
        my_comment: '',
        comments: [],
      };
      return { ...slot, dishes: [...slot.dishes, newSlotDish] };
    });
  };

  const buildDraftPayload = (m: WeeklyMenu) => ({
    title: m.title,
    note: m.note,
    slots: m.slots.map((s) => ({
      day_of_week: s.day_of_week,
      meal_type: s.meal_type,
      is_special: s.is_special,
      special_label: s.special_label,
      note: s.note,
      dish_ids: s.dishes.map((d) => d.dish_id),
    })),
  });

  const handleSaveDraft = async (): Promise<boolean> => {
    if (!menu || saving) return false;
    setSaving(true);
    try {
      const res = await api.saveAdminMenuDraft(weekStart, buildDraftPayload(menu));
      if (res.menu) setMenu(res.menu);
      setDirty(false);
      onNotify('success', '草稿已保存（可随时继续编辑）');
      onDataChanged();
      return true;
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '保存失败');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!menu || publishing) return;
    setPublishing(true);
    try {
      // 发布前先保存当前修改
      if (dirty || menu.id === null) {
        const saved = await api.saveAdminMenuDraft(weekStart, buildDraftPayload(menu));
        if (saved.menu) setMenu(saved.menu);
        setDirty(false);
      }

      const res = await api.publishMenu(weekStart);
      if (res.menu) setMenu(res.menu);
      setPublishErrors([]);
      onNotify('success', '食谱已通过配比校验并正式发布！全员现在可见～');
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const v = (err.data as { validation?: { violations?: { day_of_week: number; meal_type: MealType; summary: string }[] } })?.validation;
        const list = (v?.violations ?? []).map((x) => ({
          key: `${x.day_of_week}-${x.meal_type}`,
          summary: x.summary,
        }));
        setPublishErrors(list);
        if (list.length > 0) {
          const [firstDay] = list[0].key.split('-');
          setSelectedDay(Number(firstDay));
          setHighlightKey(list[0].key);
        }
        onNotify('error', err.message);
      } else {
        onNotify('error', err instanceof Error ? err.message : '发布失败');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!menu) return;
    try {
      const res = await api.unpublishMenu(weekStart);
      if (res.menu) setMenu(res.menu);
      onNotify('info', '已撤回为草稿状态');
      onDataChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '撤回失败');
    }
  };

  const jumpToSlot = (key: string) => {
    const [dStr] = key.split('-');
    setSelectedDay(Number(dStr));
    setHighlightKey(key);
    setTimeout(() => {
      document.getElementById(`planner-slot-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const weekBadge = getRelativeWeekBadge(weekStart, todayWeekStart);
  const currentPickerSlot = pickerTarget ? slotMap.get(`${pickerTarget.day}-${pickerTarget.mealType}`) : null;

  return (
    <div className="space-y-4">
      {/* 顶部控制栏 */}
      <div className="warm-card p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWeekStart(addDaysLocal(weekStart, -7))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4EDE3] text-[#5B4D44] hover:bg-[#ECE2D5] cursor-pointer"
              aria-label="上一周"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base md:text-lg font-bold text-[#3B312B]">
                  {formatWeekRangeLabel(weekStart)}
                </span>
                {weekBadge && (
                  <span className="rounded-full bg-[#FBEEE6] px-2 py-0.5 text-xs font-semibold text-[#D97745]">
                    {weekBadge}
                  </span>
                )}
                {menu?.status === 'published' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3ED] border border-[#C6DEC9] px-2.5 py-0.5 text-xs font-semibold text-[#3C6C54]">
                    <CheckCircle2 className="h-3 w-3" />
                    已发布
                  </span>
                ) : (
                  <span className="rounded-full bg-[#FDF4E4] border border-[#EED9B0] px-2.5 py-0.5 text-xs font-semibold text-[#9A6520]">
                    草稿
                  </span>
                )}
                {dirty && <span className="text-xs text-[#C66130] font-medium">· 有未保存修改</span>}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setWeekStart(addDaysLocal(weekStart, 7))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4EDE3] text-[#5B4D44] hover:bg-[#ECE2D5] cursor-pointer"
              aria-label="下一周"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={saving || loading}
              onClick={handleSaveDraft}
              className="warm-btn-secondary text-xs md:text-sm py-2"
            >
              <Save className="h-4 w-4" />
              {saving ? '保存中…' : '保存草稿'}
            </button>

            {menu?.status === 'published' && (
              <button
                type="button"
                onClick={handleUnpublish}
                className="warm-btn-secondary text-xs md:text-sm py-2 text-[#8E6552]"
                title="撤回后成员端暂不可见"
              >
                <EyeOff className="h-4 w-4" />
                撤回
              </button>
            )}

            <button
              type="button"
              disabled={publishing || loading}
              onClick={handlePublish}
              className="warm-btn-primary text-xs md:text-sm py-2"
            >
              <Send className="h-4 w-4" />
              {publishing ? '校验发布中…' : '校验并发布'}
            </button>
          </div>
        </div>

        {/* 标题与周贴士 */}
        {menu && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={menu.title}
              onChange={(e) => {
                setMenu({ ...menu, title: e.target.value });
                setDirty(true);
              }}
              placeholder="本周食谱标题（如：元旦暖心食谱）"
              maxLength={60}
              className="warm-input py-2 text-sm"
            />
            <input
              type="text"
              value={menu.note}
              onChange={(e) => {
                setMenu({ ...menu, note: e.target.value });
                setDirty(true);
              }}
              placeholder="厨房周公告 / 贴士（选填，成员首页可见）"
              maxLength={400}
              className="warm-input py-2 text-sm md:col-span-2"
            />
          </div>
        )}

        {/* 配比总览提示条 */}
        {weeklyValidation && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs ${
              weeklyValidation.valid
                ? 'bg-[#EFF6F1] border-[#CBE0D3] text-[#3B6952]'
                : 'bg-[#FDF4E4] border-[#EFD7AB] text-[#8E5B1E]'
            }`}
          >
            <div className="flex items-center gap-2">
              {weeklyValidation.valid ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>
                {weeklyValidation.valid
                  ? `全周 21 餐全部达标（其中特殊餐 ${weeklyValidation.special_count} 餐），可以随时发布！`
                  : `当前有 ${weeklyValidation.invalid_count} 餐未满足配比要求（草稿可随时暂存，发布前需补齐或设为特殊餐）`}
              </span>
            </div>
            {!weeklyValidation.valid && weeklyValidation.violations.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  jumpToSlot(
                    `${weeklyValidation.violations[0].day_of_week}-${weeklyValidation.violations[0].meal_type}`
                  )
                }
                className="font-semibold underline cursor-pointer"
              >
                定位到第 1 处
              </button>
            )}
          </div>
        )}

        {/* 发布拦截详情 */}
        {publishErrors.length > 0 && (
          <div className="rounded-xl bg-[#FBECEB] border border-[#ECC3C1] p-3 space-y-1.5">
            <p className="text-xs font-bold text-[#9A3A3A]">发布未通过，请点击以下餐次处理：</p>
            <div className="flex flex-wrap gap-1.5">
              {publishErrors.map((err) => (
                <button
                  key={err.key}
                  type="button"
                  onClick={() => jumpToSlot(err.key)}
                  className="rounded-lg bg-white border border-[#E7B5B2] px-2.5 py-1 text-xs text-[#9A3A3A] hover:bg-[#FFF5F5] cursor-pointer"
                >
                  {err.summary}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 星期切换（简洁高效，手机电脑都能专心排好每一天） */}
      <div className="grid grid-cols-7 gap-1.5 md:gap-2">
        {[1, 2, 3, 4, 5, 6, 7].map((day) => {
          const dateStr = addDaysLocal(weekStart, day - 1);
          const isSelected = selectedDay === day;
          const dayValidations = (weeklyValidation?.slots ?? []).filter((s) => s.day_of_week === day);
          const hasInvalid = dayValidations.some((s) => !s.valid);
          const hasSpecial = dayValidations.some((s) => s.status === 'special');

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
              <span
                className={`text-[10px] font-semibold ${
                  isSelected
                    ? 'text-white/90'
                    : hasInvalid
                      ? 'text-[#C26A27]'
                      : 'text-[#4E8068]'
                }`}
              >
                {hasInvalid ? '待完善' : hasSpecial ? '含特餐' : '已达标'}
              </span>
            </button>
          );
        })}
      </div>

      {/* 当日早/中/晚 3 餐编辑卡片 */}
      {loading || !menu ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">正在加载排菜工作台…</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {MEAL_TYPE_ORDER.map((mealType) => {
            const key = `${selectedDay}-${mealType}`;
            const slot = slotMap.get(key) ?? {
              day_of_week: selectedDay,
              meal_type: mealType,
              is_special: false,
              special_label: '',
              note: '',
              dishes: [],
            };
            const val = validateMealSlot(slot, rules, categories, categoryGroups, groupRules);
            const isHighlighted = highlightKey === key;

            return (
              <div
                key={key}
                id={`planner-slot-${key}`}
                className={`warm-card p-4 flex flex-col gap-3 transition ${
                  isHighlighted ? 'ring-2 ring-[#C75B5B] ring-offset-2 ring-offset-[#FAF6F0]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#3B312B]">
                      {DAY_LABELS[selectedDay]} · {MEAL_TYPE_LABELS[mealType]}
                    </h3>
                    <p
                      className={`text-xs font-medium mt-0.5 ${
                        val.status === 'special'
                          ? 'text-[#B86228]'
                          : val.valid
                            ? 'text-[#477860]'
                            : 'text-[#C26A27]'
                      }`}
                    >
                      {val.status === 'special'
                        ? '特殊餐食 · 已豁免配比限制'
                        : val.valid
                          ? '配比已达标 ✓'
                          : '配比待调整'}
                    </p>
                  </div>

                  {/* 特殊餐食开关 */}
                  <label className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF2E7] border border-[#EED9BD] px-2.5 py-1 text-xs font-semibold text-[#9C5C24] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={slot.is_special}
                      onChange={(e) =>
                        updateSlot(selectedDay, mealType, (s) => ({
                          ...s,
                          is_special: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[#D97745]"
                    />
                    <Sparkles className="h-3 w-3" />
                    特殊餐
                  </label>
                </div>

                {/* 特殊餐食说明 */}
                {slot.is_special ? (
                  <div className="rounded-xl bg-[#FCF5EA] border border-[#F0DCC1] p-3 space-y-2">
                    <input
                      type="text"
                      value={slot.special_label}
                      onChange={(e) =>
                        updateSlot(selectedDay, mealType, (s) => ({
                          ...s,
                          special_label: e.target.value,
                        }))
                      }
                      placeholder="特殊餐名称（如：暖冬火锅日 / 团建停餐）"
                      maxLength={40}
                      className="warm-input py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={slot.note}
                      onChange={(e) =>
                        updateSlot(selectedDay, mealType, (s) => ({
                          ...s,
                          note: e.target.value,
                        }))
                      }
                      placeholder="给成员看的说明（选填）"
                      maxLength={200}
                      className="warm-input py-1.5 text-sm"
                    />
                  </div>
                ) : (
                  /* 实时组合与分类配比胶囊 */
                  <div className="space-y-1.5">
                    {val.group_details.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {val.group_details.map((g) => {
                          const pillStyle =
                            g.status === 'ok'
                              ? 'bg-[#E3F1E8] border-[#6EA084] text-[#2F5D46]'
                              : g.status === 'under'
                                ? 'bg-[#FDF0D5] border-[#D99B3F] text-[#8E5611]'
                                : 'bg-[#FBE4E2] border-[#CC6B65] text-[#962F2B]';
                          return (
                            <span
                              key={`g-${g.group_id}`}
                              title={g.message}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${pillStyle}`}
                            >
                              {g.group_name}合计 {g.actual}/{formatRuleRange(g.min_count, g.max_count)}
                              {g.status === 'ok' ? ' ✓' : g.status === 'under' ? ' 缺' : ' 多'}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {val.details.map((d) => {
                        const pillStyle =
                          d.status === 'ok'
                            ? 'bg-[#EEF5F0] border-[#C9DFD1] text-[#3F6B56]'
                            : d.status === 'under'
                              ? 'bg-[#FDF4E4] border-[#EED3A3] text-[#9A6019]'
                              : 'bg-[#FBECEB] border-[#EBC0BD] text-[#A23B3B]';
                        return (
                          <span
                            key={d.category_id}
                            title={d.message}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${pillStyle}`}
                          >
                            {d.category_name} {d.actual}/{formatRuleRange(d.min_count, d.max_count)}
                            {d.status === 'ok' ? ' ✓' : d.status === 'under' ? ' 缺' : ' 多'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 已排菜品列表 */}
                <div className="space-y-2 flex-1">
                  {slot.dishes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#E0D2C1] bg-[#FAF6F0] py-6 text-center text-xs text-[#9C8D82]">
                      {slot.is_special ? '特殊餐可不选菜，也可补充水果/配菜' : '点击下方「选择菜品」开始排菜'}
                    </div>
                  ) : (
                    slot.dishes.map((dish) => (
                      <div
                        key={dish.dish_id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6F0] border border-[#EDE2D4] px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CategoryBadge name={dish.category_name} colorKey={dish.color_key} />
                          <span className="text-sm font-medium text-[#3B312B] truncate">{dish.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateSlot(selectedDay, mealType, (s) => ({
                              ...s,
                              dishes: s.dishes.filter((x) => x.dish_id !== dish.dish_id),
                            }))
                          }
                          className="rounded-lg p-1 text-[#9D8D81] hover:bg-[#EFE5D8] hover:text-[#A23B3B] cursor-pointer"
                          aria-label={`移除 ${dish.name}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setPickerTarget({ day: selectedDay, mealType })}
                  className="warm-btn-secondary w-full py-2 text-sm"
                >
                  <Plus className="h-4 w-4" />
                  选择 / 新建菜品
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 选菜弹窗 */}
      <DishPickerModal
        open={pickerTarget !== null}
        title={
          pickerTarget
            ? `为 ${DAY_LABELS[pickerTarget.day]}${MEAL_TYPE_LABELS[pickerTarget.mealType]} 选择菜品`
            : '选择菜品'
        }
        categories={categories}
        dishes={dishes}
        selectedDishIds={(currentPickerSlot?.dishes ?? []).map((d) => d.dish_id)}
        onClose={() => setPickerTarget(null)}
        onToggleDish={handleToggleDish}
        onDishCreated={(newDish) => setDishes((prev) => [newDish, ...prev])}
        onNotify={onNotify}
      />
    </div>
  );
}
