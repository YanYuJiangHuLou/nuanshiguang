import { useEffect, useState } from 'react';
import { Plus, Trash2, Save, SlidersHorizontal, Tags, KeyRound, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { formatRuleRange } from '../../../shared/ratioValidator.ts';
import {
  type Category,
  type CategoryColorKey,
  MEAL_TYPE_LABELS,
  MEAL_TYPE_ORDER,
  type MealRule,
  type MealType,
} from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { COLOR_OPTIONS, getCategoryTheme } from '../../lib/colors.ts';
import { formatDateTimeShort } from '../../lib/week.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';

interface RulesSettingsViewProps {
  onConfigChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function RulesSettingsView({ onConfigChanged, onNotify }: RulesSettingsViewProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<MealRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRules, setSavingRules] = useState(false);

  // 新增分类
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState<CategoryColorKey>('olive');
  const [addingCat, setAddingCat] = useState(false);

  // 规则表单本地状态：key = `${mealType}-${catId}`
  const [ruleDraft, setRuleDraft] = useState<Record<string, { min: string; max: string }>>({});

  // 管理员口令设置状态
  const [passcodeStatus, setPasscodeStatus] = useState<{ is_custom: boolean; updated_at: string | null } | null>(null);
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscodes, setShowPasscodes] = useState(false);
  const [changingPasscode, setChangingPasscode] = useState(false);

  const syncRuleDraft = (cats: Category[], rls: MealRule[]) => {
    const map = new Map<string, MealRule>();
    for (const r of rls) {
      map.set(`${r.meal_type}-${r.category_id}`, r);
    }
    const next: Record<string, { min: string; max: string }> = {};
    for (const mt of MEAL_TYPE_ORDER) {
      for (const c of cats) {
        const key = `${mt}-${c.id}`;
        const existing = map.get(key);
        next[key] = {
          min: String(existing ? existing.min_count : 0),
          max: existing && existing.max_count !== null ? String(existing.max_count) : '',
        };
      }
    }
    setRuleDraft(next);
  };

  const loadConfig = async () => {
    setLoading(true);
    try {
      const [boot, passRes] = await Promise.all([api.bootstrap(), api.getPasscodeStatus()]);
      setCategories(boot.categories);
      setRules(boot.rules);
      syncRuleDraft(boot.categories, boot.rules);
      setPasscodeStatus(passRes);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '加载配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim() || addingCat) return;
    setAddingCat(true);
    try {
      const res = await api.createCategory({
        name: newCatName.trim(),
        color_key: newCatColor,
      });
      setCategories(res.categories);
      setRules(res.rules);
      syncRuleDraft(res.categories, res.rules);
      setNewCatName('');
      onConfigChanged();
      onNotify('success', `已新增分类「${newCatName.trim()}」`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '新增分类失败');
    } finally {
      setAddingCat(false);
    }
  };

  const handleUpdateCategoryColor = async (cat: Category, color: CategoryColorKey) => {
    try {
      const res = await api.updateCategory(cat.id, {
        name: cat.name,
        color_key: color,
        sort_order: cat.sort_order,
      });
      setCategories(res.categories);
      onConfigChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '更新颜色失败');
    }
  };

  const handleRenameCategory = async (cat: Category, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === cat.name) return;
    try {
      const res = await api.updateCategory(cat.id, {
        name: trimmed,
        color_key: cat.color_key,
        sort_order: cat.sort_order,
      });
      setCategories(res.categories);
      onConfigChanged();
      onNotify('success', `分类已重命名为「${trimmed}」`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '重命名失败');
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!window.confirm(`确定删除分类「${cat.name}」吗？（分类下仍有菜品时无法删除）`)) return;
    try {
      const res = await api.deleteCategory(cat.id);
      setCategories(res.categories);
      setRules(res.rules);
      syncRuleDraft(res.categories, res.rules);
      onConfigChanged();
      onNotify('success', `已删除分类「${cat.name}」`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '删除失败');
    }
  };

  const updateDraftField = (mt: MealType, catId: number, field: 'min' | 'max', value: string) => {
    const cleaned = value.replace(/[^\d]/g, '');
    const key = `${mt}-${catId}`;
    setRuleDraft((prev) => ({
      ...prev,
      [key]: {
        min: field === 'min' ? cleaned : (prev[key]?.min ?? '0'),
        max: field === 'max' ? cleaned : (prev[key]?.max ?? ''),
      },
    }));
  };

  const handleSaveRules = async () => {
    if (savingRules) return;
    const payload: MealRule[] = [];

    for (const mt of MEAL_TYPE_ORDER) {
      for (const c of categories) {
        const key = `${mt}-${c.id}`;
        const d = ruleDraft[key] ?? { min: '0', max: '' };
        const min = d.min === '' ? 0 : Number(d.min);
        const max = d.max === '' ? null : Number(d.max);
        if (max !== null && max < min) {
          onNotify('error', `${MEAL_TYPE_LABELS[mt]}「${c.name}」的最多数量不能小于最少数量`);
          return;
        }
        payload.push({
          meal_type: mt,
          category_id: c.id,
          min_count: min,
          max_count: max,
        });
      }
    }

    setSavingRules(true);
    try {
      const res = await api.saveRules(payload);
      setRules(res.rules);
      syncRuleDraft(categories, res.rules);
      onConfigChanged();
      onNotify('success', '三餐配比区间已保存，排菜时立即生效！');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '保存规则失败');
    } finally {
      setSavingRules(false);
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changingPasscode) return;

    const cur = currentPasscode.trim();
    const next = newPasscode.trim();
    const confirm = confirmPasscode.trim();

    if (!cur) {
      onNotify('error', '请输入当前口令');
      return;
    }
    if (next.length < 4 || next.length > 64) {
      onNotify('error', '新口令长度需在 4～64 个字符之间');
      return;
    }
    if (next !== confirm) {
      onNotify('error', '两次输入的新口令不一致');
      return;
    }

    setChangingPasscode(true);
    try {
      const res = await api.changePasscode({
        current_passcode: cur,
        new_passcode: next,
      });
      setPasscodeStatus({ is_custom: res.is_custom, updated_at: res.updated_at });
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      onNotify('success', '管理员口令已更新！其他设备需使用新口令重新登录');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '修改口令失败');
    } finally {
      setChangingPasscode(false);
    }
  };

  if (loading) {
    return <div className="warm-card p-10 text-center text-sm text-[#8F8076]">正在加载分类与配比设置…</div>;
  }

  return (
    <div className="space-y-4">
      {/* 分类管理 */}
      <div className="warm-card p-4 md:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-xl bg-[#FBEEE6] text-[#D97745] flex items-center justify-center">
            <Tags className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#3B312B]">菜品分类管理</h2>
            <p className="text-xs text-[#88796F]">
              可自由增删分类、修改名称或标签色（点击名称修改，失焦自动保存）
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="rounded-xl bg-[#FAF6F0] border border-[#EDE2D4] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <CategoryBadge name={cat.name} colorKey={cat.color_key} size="sm" />
                <input
                  type="text"
                  defaultValue={cat.name}
                  onBlur={(e) => handleRenameCategory(cat, e.target.value)}
                  maxLength={20}
                  className="warm-input py-1 text-sm w-32"
                  aria-label={`${cat.name} 分类名称`}
                />
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2">
                <div className="flex items-center gap-1">
                  {COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleUpdateCategoryColor(cat, opt.key)}
                      title={opt.label}
                      className={`h-5 w-5 rounded-full ${opt.dot} cursor-pointer transition ${
                        cat.color_key === opt.key ? 'ring-2 ring-offset-2 ring-[#4E423A]' : 'opacity-55 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteCategory(cat)}
                  className="rounded-lg p-1.5 text-[#9B7A72] hover:bg-[#FBECEB] hover:text-[#A13E3E] cursor-pointer"
                  aria-label={`删除 ${cat.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="新增分类名称（如：饮品 / 小吃）"
            maxLength={20}
            className="warm-input py-2 text-sm flex-1"
          />
          <select
            value={newCatColor}
            onChange={(e) => setNewCatColor(e.target.value as CategoryColorKey)}
            className="warm-input py-2 text-sm sm:w-36"
          >
            {COLOR_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          <button type="submit" disabled={addingCat || !newCatName.trim()} className="warm-btn-secondary text-sm shrink-0">
            <Plus className="h-4 w-4" />
            添加分类
          </button>
        </form>
      </div>

      {/* 每餐配比区间配置 */}
      <div className="warm-card p-4 md:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-xl bg-[#EAF3ED] text-[#5D8A73] flex items-center justify-center">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#3B312B]">每餐配比区间设置</h2>
              <p className="text-xs text-[#88796F]">
                填写「最少 ～ 最多」道数；两者相同即严格固定数量，最多留空表示不限上限
              </p>
            </div>
          </div>

          <button type="button" disabled={savingRules} onClick={handleSaveRules} className="warm-btn-primary text-sm self-start sm:self-auto">
            <Save className="h-4 w-4" />
            {savingRules ? '保存中…' : '保存配比规则'}
          </button>
        </div>

        <div className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
          <table className="w-full min-w-[600px] border-separate border-spacing-y-2">
            <thead>
              <tr className="text-xs text-[#8A7B70]">
                <th className="text-left font-semibold px-3 py-1">菜品分类</th>
                {MEAL_TYPE_ORDER.map((mt) => (
                  <th key={mt} className="text-left font-semibold px-3 py-1">
                    {MEAL_TYPE_LABELS[mt]}（最少 ～ 最多）
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => {
                const theme = getCategoryTheme(cat.color_key);
                return (
                  <tr key={cat.id} className="bg-[#FAF6F0]">
                    <td className="px-3 py-3 rounded-l-xl border-y border-l border-[#EDE2D4]">
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${theme.dot}`} />
                        <span className="font-semibold text-sm text-[#3B312B]">{cat.name}</span>
                      </div>
                    </td>
                    {MEAL_TYPE_ORDER.map((mt, idx) => {
                      const key = `${mt}-${cat.id}`;
                      const draft = ruleDraft[key] ?? { min: '0', max: '' };
                      const minNum = draft.min === '' ? 0 : Number(draft.min);
                      const maxNum = draft.max === '' ? null : Number(draft.max);
                      const isLast = idx === MEAL_TYPE_ORDER.length - 1;
                      return (
                        <td
                          key={mt}
                          className={`px-3 py-2.5 border-y border-[#EDE2D4] ${
                            isLast ? 'rounded-r-xl border-r' : ''
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={draft.min}
                              onChange={(e) => updateDraftField(mt, cat.id, 'min', e.target.value)}
                              className="warm-input py-1 px-2 text-sm text-center w-12"
                              aria-label={`${MEAL_TYPE_LABELS[mt]}${cat.name}最少`}
                            />
                            <span className="text-[#9A8B80] text-xs">~</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={draft.max}
                              onChange={(e) => updateDraftField(mt, cat.id, 'max', e.target.value)}
                              placeholder="不限"
                              className="warm-input py-1 px-2 text-sm text-center w-14 placeholder:text-[11px]"
                              aria-label={`${MEAL_TYPE_LABELS[mt]}${cat.name}最多`}
                            />
                            <span className="text-[11px] text-[#8D7F75] ml-1 whitespace-nowrap">
                              ({formatRuleRange(minNum, maxNum)})
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {rules.length > 0 && (
          <p className="text-xs text-[#8D7F75]">
            提示：任意餐次在排菜页开启「特殊餐」后，将自动跳过以上全部配比限制。
          </p>
        )}
      </div>

      {/* 管理员口令设置 */}
      <div className="warm-card p-4 md:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-xl bg-[#FDF3E1] text-[#B87A2A] flex items-center justify-center">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#3B312B]">管理员口令设置</h2>
              <p className="text-xs text-[#88796F]">
                修改后口令会以加密哈希形式保存，其他设备需使用新口令重新登录
              </p>
            </div>
          </div>

          {passcodeStatus && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold self-start sm:self-auto ${
                passcodeStatus.is_custom
                  ? 'bg-[#EAF3ED] border-[#C6DEC9] text-[#3C6C54]'
                  : 'bg-[#FDF4E4] border-[#EED9B0] text-[#9A6520]'
              }`}
            >
              {passcodeStatus.is_custom ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已使用自定义口令
                  {passcodeStatus.updated_at ? ` · ${formatDateTimeShort(passcodeStatus.updated_at)}` : ''}
                </>
              ) : (
                '当前使用初始默认口令'
              )}
            </span>
          )}
        </div>

        <form onSubmit={handleChangePasscode} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#7A6B60] mb-1">当前口令</label>
              <input
                type={showPasscodes ? 'text' : 'password'}
                value={currentPasscode}
                onChange={(e) => setCurrentPasscode(e.target.value)}
                placeholder="输入当前口令"
                autoComplete="current-password"
                className="warm-input py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#7A6B60] mb-1">新口令（4～64 位）</label>
              <input
                type={showPasscodes ? 'text' : 'password'}
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder="输入新口令"
                minLength={4}
                maxLength={64}
                autoComplete="new-password"
                className="warm-input py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#7A6B60] mb-1">确认新口令</label>
              <input
                type={showPasscodes ? 'text' : 'password'}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="再次输入新口令"
                minLength={4}
                maxLength={64}
                autoComplete="new-password"
                className="warm-input py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
            <button
              type="button"
              onClick={() => setShowPasscodes((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7A6B60] hover:text-[#3B312B] cursor-pointer"
            >
              {showPasscodes ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPasscodes ? '隐藏口令' : '显示口令'}
            </button>

            <button
              type="submit"
              disabled={changingPasscode || !currentPasscode.trim() || !newPasscode.trim() || !confirmPasscode.trim()}
              className="warm-btn-primary text-sm"
            >
              <Save className="h-4 w-4" />
              {changingPasscode ? '更新中…' : '更新管理员口令'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
