import { useEffect, useState } from 'react';
import { Heart, Plus, Sparkles, CheckCircle2, Clock } from 'lucide-react';
import type { Category, Wish } from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { getSavedNickname, saveNickname } from '../../lib/clientIdentity.ts';
import { formatDateTimeShort } from '../../lib/week.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';

interface WishPoolViewProps {
  categories: Category[];
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function WishPoolView({ categories, onNotify }: WishPoolViewProps) {
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'adopted'>('all');

  const [dishName, setDishName] = useState('');
  const [categoryId, setCategoryId] = useState<number | ''>(categories[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [nickname, setNickname] = useState(() => getSavedNickname());
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [votingId, setVotingId] = useState<number | null>(null);

  useEffect(() => {
    if (categoryId === '' && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  const fetchWishes = async (filter: 'all' | 'open' | 'adopted') => {
    setLoading(true);
    try {
      const res = await api.getWishes(filter);
      setWishes(res.wishes);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '加载许愿池失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWishes(statusFilter);
  }, [statusFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dishName.trim() || submitting) return;
    setSubmitting(true);
    if (!isAnonymous && nickname.trim()) {
      saveNickname(nickname);
    }
    try {
      const res = await api.createWish({
        dish_name: dishName.trim(),
        category_id: categoryId === '' ? null : Number(categoryId),
        reason: reason.trim(),
        author_name: nickname.trim(),
        is_anonymous: isAnonymous,
      });
      setWishes(res.wishes);
      setDishName('');
      setReason('');
      onNotify('success', '许愿已提交，并自动为你投上 +1 票！');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (wish: Wish) => {
    if (votingId === wish.id) return;
    setVotingId(wish.id);
    try {
      const res = await api.toggleWishVote(wish.id);
      setWishes((prev) =>
        prev.map((w) =>
          w.id === wish.id
            ? { ...w, vote_count: res.vote_count, voted_by_me: res.voted_by_me }
            : w
        )
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '操作失败');
    } finally {
      setVotingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 提交许愿卡片 */}
      <form onSubmit={handleSubmit} className="warm-card p-4 md:p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-xl bg-[#FBEEE6] text-[#D97745] flex items-center justify-center">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#3B312B]">下周想吃什么？</h2>
            <p className="text-xs text-[#88796F]">提名一道菜，大家 +1 附议越多，越容易排进下周食谱～</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={dishName}
            onChange={(e) => setDishName(e.target.value)}
            maxLength={40}
            required
            placeholder="想吃的菜名（如：番茄牛腩）"
            className="warm-input md:col-span-2"
          />
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}
            className="warm-input"
          >
            <option value="">不限分类</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={160}
          placeholder="简单说说理由或做法偏好（选填，比如微辣/多点土豆）"
          className="warm-input"
        />

        <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-sm text-[#5A4B42] cursor-pointer">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="h-4 w-4 rounded accent-[#D97745]"
              />
              匿名
            </label>
            {!isAnonymous && (
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={20}
                placeholder="你的昵称（选填）"
                className="warm-input w-36 py-1.5 text-sm"
              />
            )}
          </div>

          <button type="submit" disabled={submitting || !dishName.trim()} className="warm-btn-primary text-sm">
            <Plus className="h-4 w-4" />
            {submitting ? '提交中…' : '许愿这道菜'}
          </button>
        </div>
      </form>

      {/* 筛选条 */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="inline-flex rounded-xl bg-[#F2EBE0] p-1">
          {[
            { key: 'all' as const, label: '全部许愿' },
            { key: 'open' as const, label: '待采纳' },
            { key: 'adopted' as const, label: '已采纳' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                statusFilter === tab.key ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#7A6B60]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#8D7F75]">按票数高低排序</span>
      </div>

      {/* 许愿列表 */}
      {loading ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">正在加载许愿池…</div>
      ) : wishes.length === 0 ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">
          这里还没有许愿，快来写下第一道想吃的菜吧～
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {wishes.map((wish) => (
            <div key={wish.id} className="warm-card p-4 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-base font-bold text-[#3B312B]">{wish.dish_name}</span>
                  {wish.category_name && (
                    <CategoryBadge name={wish.category_name} colorKey={wish.color_key} />
                  )}
                  {wish.status === 'adopted' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3ED] border border-[#C6DEC9] px-2 py-0.5 text-[11px] font-semibold text-[#3C6C54]">
                      <CheckCircle2 className="h-3 w-3" />
                      已采纳
                    </span>
                  )}
                  {wish.status === 'declined' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F2EDE7] px-2 py-0.5 text-[11px] font-medium text-[#87786E]">
                      <Clock className="h-3 w-3" />
                      暂缓
                    </span>
                  )}
                </div>

                {wish.reason && (
                  <p className="text-sm text-[#66584E] leading-relaxed">{wish.reason}</p>
                )}

                <div className="text-xs text-[#96877C]">
                  {wish.author_name} · {formatDateTimeShort(wish.created_at)}
                </div>

                {wish.admin_note && (
                  <div className="rounded-xl bg-[#F4F8F5] border border-[#D8E7DC] px-3 py-2 text-xs text-[#3F6B56] mt-1">
                    <span className="font-semibold">厨房回复：</span>
                    {wish.admin_note}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={votingId === wish.id}
                onClick={() => handleVote(wish)}
                className={`shrink-0 flex flex-col items-center justify-center min-w-[60px] rounded-2xl border px-2.5 py-2.5 transition cursor-pointer ${
                  wish.voted_by_me
                    ? 'bg-[#D97745] border-[#D97745] text-white shadow-md shadow-[#D97745]/20'
                    : 'bg-[#FAF6F0] border-[#E7DCCE] text-[#66584E] hover:bg-[#F3EAE0]'
                }`}
              >
                <Heart className={`h-4 w-4 ${wish.voted_by_me ? 'fill-current' : ''}`} />
                <span className="text-sm font-bold leading-tight mt-0.5">{wish.vote_count}</span>
                <span className="text-[10px] leading-none mt-0.5 opacity-90">
                  {wish.voted_by_me ? '已附议' : '想吃'}
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
