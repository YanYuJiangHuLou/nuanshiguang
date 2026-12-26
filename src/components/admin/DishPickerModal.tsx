import { useMemo, useState } from 'react';
import { Plus, Search, Check, X } from 'lucide-react';
import type { Category, Dish } from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';

interface DishPickerModalProps {
  open: boolean;
  title: string;
  categories: Category[];
  dishes: Dish[];
  selectedDishIds: number[];
  onClose: () => void;
  onToggleDish: (dish: Dish) => void;
  onDishCreated: (dish: Dish) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function DishPickerModal({
  open,
  title,
  categories,
  dishes,
  selectedDishIds,
  onClose,
  onToggleDish,
  onDishCreated,
  onNotify,
}: DishPickerModalProps) {
  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCatId, setNewCatId] = useState<number>(categories[0]?.id ?? 1);
  const [newTags, setNewTags] = useState('');
  const [creating, setCreating] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedDishIds), [selectedDishIds]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return dishes.filter((d) => {
      if (d.is_archived) return false;
      if (selectedCat !== 'all' && d.category_id !== selectedCat) return false;
      if (!kw) return true;
      return (
        d.name.toLowerCase().includes(kw) ||
        (d.tags ?? '').toLowerCase().includes(kw) ||
        (d.description ?? '').toLowerCase().includes(kw)
      );
    });
  }, [dishes, selectedCat, keyword]);

  if (!open) return null;

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      const catId = selectedCat !== 'all' ? selectedCat : newCatId;
      const res = await api.createDish({
        name: newName.trim(),
        category_id: catId,
        tags: newTags.trim(),
        description: '',
      });
      onDishCreated(res.dish);
      onToggleDish(res.dish);
      setNewName('');
      setNewTags('');
      setShowQuickCreate(false);
      onNotify('success', `已新建「${res.dish.name}」并加入本餐`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '新建菜品失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#2C231D]/45 backdrop-blur-[2px] flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-2xl rounded-t-3xl md:rounded-3xl bg-[#FFFDF9] border border-[#EADFD1] shadow-2xl max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#F0E6DA]">
          <div>
            <h3 className="text-base md:text-lg font-bold text-[#3B312B]">{title}</h3>
            <p className="text-xs text-[#8D7F75]">点击菜品即可加入或取消，已选 {selectedDishIds.length} 道</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#8A7B70] hover:bg-[#F3ECE2] cursor-pointer"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 border-b border-[#F2E9DE] space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[#A19288] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索菜名或标签…"
                className="warm-input pl-9 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setShowQuickCreate((v) => !v);
                if (selectedCat !== 'all') setNewCatId(selectedCat);
                if (keyword.trim() && !newName.trim()) setNewName(keyword.trim());
              }}
              className="warm-btn-secondary text-xs whitespace-nowrap py-2"
            >
              <Plus className="h-4 w-4" />
              快速新建
            </button>
          </div>

          {showQuickCreate && (
            <form
              onSubmit={handleQuickCreate}
              className="rounded-2xl bg-[#FAF3E9] border border-[#EEDCC5] p-3 grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="新菜品名称"
                required
                className="warm-input py-1.5 text-sm sm:col-span-2"
              />
              <select
                value={selectedCat !== 'all' ? selectedCat : newCatId}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setNewCatId(v);
                  if (selectedCat !== 'all') setSelectedCat(v);
                }}
                className="warm-input py-1.5 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={creating} className="warm-btn-primary py-1.5 text-sm">
                {creating ? '创建中…' : '新建并加入'}
              </button>
            </form>
          )}

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                selectedCat === 'all'
                  ? 'bg-[#4E423A] border-[#4E423A] text-white'
                  : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6B5D53] hover:bg-[#F3ECE2]'
              }`}
            >
              全部
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCat(c.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                  selectedCat === c.id
                    ? 'bg-[#D97745] border-[#D97745] text-white'
                    : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6B5D53] hover:bg-[#F3ECE2]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
          {filtered.length === 0 ? (
            <div className="col-span-full py-10 text-center text-sm text-[#95867B]">
              没有找到匹配菜品，可点击右上角「快速新建」直接添加～
            </div>
          ) : (
            filtered.map((dish) => {
              const selected = selectedSet.has(dish.id);
              return (
                <button
                  key={dish.id}
                  type="button"
                  onClick={() => onToggleDish(dish)}
                  className={`text-left rounded-2xl border p-3 flex items-center justify-between gap-2 transition cursor-pointer ${
                    selected
                      ? 'bg-[#FBEEE6] border-[#D97745] shadow-sm'
                      : 'bg-[#FFFDF9] border-[#EAE0D3] hover:bg-[#FAF4EC]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <CategoryBadge name={dish.category_name ?? ''} colorKey={dish.color_key} />
                      <span className="text-sm font-semibold text-[#3B312B] truncate">{dish.name}</span>
                    </div>
                    {(dish.tags || dish.description) && (
                      <p className="text-xs text-[#8E7F74] truncate">
                        {dish.description || dish.tags.split(',').filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                  <span
                    className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 border ${
                      selected
                        ? 'bg-[#D97745] border-[#D97745] text-white'
                        : 'bg-[#FAF6F0] border-[#DFD2C2] text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#F0E6DA] flex justify-end">
          <button type="button" onClick={onClose} className="warm-btn-primary text-sm px-6">
            完成选菜
          </button>
        </div>
      </div>
    </div>
  );
}
