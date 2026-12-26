import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, RotateCcw, ThumbsUp, ThumbsDown, X } from 'lucide-react';
import type { Category, Dish } from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';

interface DishLibraryViewProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function DishLibraryView({ onNotify }: DishLibraryViewProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [editing, setEditing] = useState<Dish | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<number>(1);
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [boot, dishRes] = await Promise.all([api.bootstrap(), api.getDishes(true)]);
      setCategories(boot.categories);
      setDishes(dishRes.dishes);
      if (boot.categories[0]) {
        setCategoryId((prev) => prev || boot.categories[0].id);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '加载菜品库失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return dishes.filter((d) => {
      if (!showArchived && d.is_archived) return false;
      if (selectedCat !== 'all' && d.category_id !== selectedCat) return false;
      if (!kw) return true;
      return (
        d.name.toLowerCase().includes(kw) ||
        (d.tags ?? '').toLowerCase().includes(kw) ||
        (d.description ?? '').toLowerCase().includes(kw)
      );
    });
  }, [dishes, showArchived, selectedCat, keyword]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategoryId(selectedCat !== 'all' ? selectedCat : (categories[0]?.id ?? 1));
    setTags('');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (d: Dish) => {
    setEditing(d);
    setName(d.name);
    setCategoryId(d.category_id);
    setTags(d.tags ?? '');
    setDescription(d.description ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (editing) {
        const res = await api.updateDish(editing.id, {
          name: name.trim(),
          category_id: categoryId,
          tags: tags.trim(),
          description: description.trim(),
          is_archived: editing.is_archived,
        });
        setDishes((prev) => prev.map((x) => (x.id === editing.id ? { ...x, ...res.dish } : x)));
        onNotify('success', `已更新「${res.dish.name}」`);
      } else {
        const res = await api.createDish({
          name: name.trim(),
          category_id: categoryId,
          tags: tags.trim(),
          description: description.trim(),
        });
        setDishes((prev) => [res.dish, ...prev]);
        onNotify('success', `已添加「${res.dish.name}」`);
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (d: Dish) => {
    if (!window.confirm(`确定删除菜品「${d.name}」吗？（若已在历史食谱中使用，将自动归档保留记录）`)) {
      return;
    }
    try {
      const res = await api.deleteDish(d.id);
      if (res.archived) {
        setDishes((prev) => prev.map((x) => (x.id === d.id ? { ...x, is_archived: 1 } : x)));
      } else {
        setDishes((prev) => prev.filter((x) => x.id !== d.id));
      }
      onNotify('success', res.message);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleRestore = async (d: Dish) => {
    try {
      const res = await api.updateDish(d.id, {
        name: d.name,
        category_id: d.category_id,
        tags: d.tags,
        description: d.description,
        is_archived: 0,
      });
      setDishes((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...res.dish, is_archived: 0 } : x)));
      onNotify('success', `已恢复「${d.name}」`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '恢复失败');
    }
  };

  return (
    <div className="space-y-4">
      <div className="warm-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-base font-bold text-[#3B312B]">常用菜品库</h2>
            <p className="text-xs text-[#88796F]">
              共 {dishes.filter((d) => !d.is_archived).length} 道在用菜品，排菜时按分类直接点选复用
            </p>
          </div>
          <button type="button" onClick={openCreate} className="warm-btn-primary text-sm self-start sm:self-auto">
            <Plus className="h-4 w-4" />
            新增菜品
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#A19288] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索菜名、标签或描述…"
              className="warm-input pl-9 py-2 text-sm"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#6B5D53] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="h-4 w-4 rounded accent-[#D97745]"
            />
            显示已归档菜品
          </label>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
              selectedCat === 'all'
                ? 'bg-[#4E423A] border-[#4E423A] text-white'
                : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6B5D53]'
            }`}
          >
            全部
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCat(c.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
                selectedCat === c.id
                  ? 'bg-[#D97745] border-[#D97745] text-white'
                  : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#6B5D53]'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">正在加载菜品库…</div>
      ) : filtered.length === 0 ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">没有符合条件的菜品</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((dish) => (
            <div
              key={dish.id}
              className={`warm-card p-4 flex flex-col justify-between gap-3 ${
                dish.is_archived ? 'opacity-65 bg-[#F6F1EA]' : ''
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CategoryBadge name={dish.category_name ?? ''} colorKey={dish.color_key} />
                    <span className="font-bold text-[#3B312B]">{dish.name}</span>
                    {dish.is_archived ? (
                      <span className="rounded bg-[#E5DDD2] px-1.5 py-0.5 text-[10px] text-[#7A6B60]">
                        已归档
                      </span>
                    ) : null}
                  </div>
                </div>

                {dish.description && (
                  <p className="text-xs text-[#7B6B60] leading-relaxed">{dish.description}</p>
                )}

                {dish.tags && (
                  <div className="flex flex-wrap gap-1">
                    {dish.tags
                      .split(/[,，]/)
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-[#F6EFE6] px-1.5 py-0.5 text-[11px] text-[#7E6C5F]"
                        >
                          {t}
                        </span>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#F0E6DA]">
                <div className="flex items-center gap-2.5 text-xs text-[#7A6B60]">
                  <span className="inline-flex items-center gap-1 text-[#3F6B56]">
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {dish.like_count ?? 0}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#A24949]">
                    <ThumbsDown className="h-3.5 w-3.5" />
                    {dish.dislike_count ?? 0}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {dish.is_archived ? (
                    <button
                      type="button"
                      onClick={() => handleRestore(dish)}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-[#3F6B56] hover:bg-[#EAF3ED] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      恢复
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(dish)}
                        className="rounded-lg p-1.5 text-[#7A6B60] hover:bg-[#F3ECE2] cursor-pointer"
                        aria-label="编辑"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(dish)}
                        className="rounded-lg p-1.5 text-[#9B7A72] hover:bg-[#FBECEB] hover:text-[#A13E3E] cursor-pointer"
                        aria-label="删除"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 新增/编辑弹窗 */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#2C231D]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#FFFDF9] border border-[#EADFD1] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#3B312B]">{editing ? '编辑菜品' : '新增菜品'}</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl p-1.5 text-[#8A7B70] hover:bg-[#F3ECE2] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#7A6B60] mb-1">菜品名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={40}
                  placeholder="例如：番茄牛腩"
                  className="warm-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#7A6B60] mb-1">所属分类</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  className="warm-input"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#7A6B60] mb-1">口味标签（选填，逗号分隔）</label>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  maxLength={80}
                  placeholder="例如：微辣,下饭,含花生"
                  className="warm-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#7A6B60] mb-1">简介说明（选填）</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  maxLength={200}
                  placeholder="食材特点或口味提示"
                  className="warm-input resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="warm-btn-secondary text-sm">
                  取消
                </button>
                <button type="submit" disabled={submitting} className="warm-btn-primary text-sm">
                  {submitting ? '保存中…' : '保存菜品'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
