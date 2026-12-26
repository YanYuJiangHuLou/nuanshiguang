import { useEffect, useState } from 'react';
import {
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  MessageSquareHeart,
  CheckCircle2,
  XCircle,
  Send,
  Heart,
} from 'lucide-react';
import type { AnalyticsResponse, Feedback, Wish } from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { formatDateTimeShort, formatWeekRangeLabel } from '../../lib/week.ts';
import { CategoryBadge } from '../ui/CategoryBadge.tsx';

interface AnalyticsViewProps {
  weekStart: string;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AnalyticsView({ weekStart, onNotify }: AnalyticsViewProps) {
  const [range, setRange] = useState<'week' | '4weeks'>('week');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [wishNotes, setWishNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAnalytics = async (r: 'week' | '4weeks') => {
    setLoading(true);
    try {
      const res = await api.getAnalytics(r, weekStart);
      setData(res);
      const rDrafts: Record<number, string> = {};
      for (const fb of res.recent_feedbacks) {
        rDrafts[fb.id] = fb.admin_reply ?? '';
      }
      setReplyDrafts(rDrafts);
      const wNotes: Record<number, string> = {};
      for (const w of res.top_wishes) {
        wNotes[w.id] = w.admin_note ?? '';
      }
      setWishNotes(wNotes);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '加载统计看板失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics(range);
  }, [range, weekStart]);

  const handleWishAction = async (wish: Wish, status: 'adopted' | 'declined', addToDishes = false) => {
    const key = `wish-${wish.id}`;
    if (busyId === key) return;
    setBusyId(key);
    try {
      await api.updateWish(wish.id, {
        status,
        admin_note: wishNotes[wish.id] ?? '',
        addToDishes,
        category_id: wish.category_id ?? undefined,
      });
      onNotify(
        'success',
        status === 'adopted'
          ? addToDishes
            ? `已采纳「${wish.dish_name}」并同步加入菜品库！`
            : `已标记「${wish.dish_name}」为已采纳`
          : `已标记「${wish.dish_name}」暂缓`
      );
      await loadAnalytics(range);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleReplyFeedback = async (fb: Feedback) => {
    const key = `fb-${fb.id}`;
    if (busyId === key) return;
    setBusyId(key);
    try {
      const reply = (replyDrafts[fb.id] ?? '').trim();
      await api.updateFeedback(fb.id, {
        status: 'resolved',
        admin_reply: reply,
      });
      onNotify('success', '回复已发布，全员现在都能看到～');
      await loadAnalytics(range);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '回复失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 范围切换 */}
      <div className="warm-card p-4 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-bold text-[#3B312B]">反馈与口碑看板</h2>
          <p className="text-xs text-[#88796F]">
            统计周期：
            {range === 'week'
              ? formatWeekRangeLabel(weekStart)
              : `近 4 周（${data?.since_week ?? ''} 起）`}
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#F3ECE2] p-1">
          <button
            type="button"
            onClick={() => setRange('week')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              range === 'week' ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#7A6B60]'
            }`}
          >
            本周
          </button>
          <button
            type="button"
            onClick={() => setRange('4weeks')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              range === '4weeks' ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#7A6B60]'
            }`}
          >
            近 4 周
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">正在汇总大家的心声…</div>
      ) : (
        <>
          {/* 核心数字 */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="warm-card p-4">
              <p className="text-xs text-[#8A7B70]">收到菜品评价</p>
              <p className="text-2xl font-bold text-[#3B312B] mt-1">{data.summary.total_ratings}</p>
            </div>
            <div className="warm-card p-4 bg-[#F4F9F5]">
              <p className="text-xs text-[#4F7D66]">喜欢 / 好评</p>
              <p className="text-2xl font-bold text-[#35634D] mt-1">{data.summary.like_count}</p>
            </div>
            <div className="warm-card p-4 bg-[#FCF2F1]">
              <p className="text-xs text-[#A65151]">需改进反馈</p>
              <p className="text-2xl font-bold text-[#9A3A3A] mt-1">{data.summary.dislike_count}</p>
            </div>
            <div className="warm-card p-4 bg-[#FDF6EB]">
              <p className="text-xs text-[#A06D2A]">待处理许愿 / 意见</p>
              <p className="text-2xl font-bold text-[#8E5D1E] mt-1">
                {data.summary.open_wishes} / {data.summary.open_feedbacks}
              </p>
            </div>
          </div>

          {/* 红榜 / 黑榜 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="warm-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-[#EAF3ED] text-[#4C7F66] flex items-center justify-center">
                  <ThumbsUp className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#3B312B]">好评红榜 Top</h3>
                  <p className="text-xs text-[#8D7F75]">最受大家欢迎的菜品</p>
                </div>
              </div>

              {data.top_liked.length === 0 ? (
                <p className="text-sm text-[#9B8C81] py-6 text-center">该周期暂无好评数据</p>
              ) : (
                <div className="space-y-2.5">
                  {data.top_liked.map((item, idx) => (
                    <div key={item.dish_id} className="rounded-xl bg-[#F7FBF8] border border-[#DCEADF] p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-[#4C7F66] w-4">{idx + 1}.</span>
                          <CategoryBadge name={item.category_name} colorKey={item.color_key} />
                          <span className="font-semibold text-sm text-[#3B312B] truncate">{item.name}</span>
                        </div>
                        <span className="text-xs font-bold text-[#35634D] shrink-0">
                          👍 {item.like_count} · 好评率 {item.score_rate}%
                        </span>
                      </div>
                      {item.recent_comments.slice(0, 2).map((cm, ci) => (
                        <p key={ci} className="text-xs text-[#64756B] pl-6">
                          「{cm.comment}」— {cm.author_name}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="warm-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-[#FBECEB] text-[#B44C4C] flex items-center justify-center">
                  <ThumbsDown className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#3B312B]">需改进榜 Top</h3>
                  <p className="text-xs text-[#8D7F75]">收到改进建议的菜品，方便下次微调</p>
                </div>
              </div>

              {data.top_disliked.length === 0 ? (
                <p className="text-sm text-[#5D8A73] py-6 text-center">太棒啦，暂时没有菜品上改进榜！</p>
              ) : (
                <div className="space-y-2.5">
                  {data.top_disliked.map((item, idx) => (
                    <div key={item.dish_id} className="rounded-xl bg-[#FDF6F5] border border-[#F0D5D3] p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-[#B44C4C] w-4">{idx + 1}.</span>
                          <CategoryBadge name={item.category_name} colorKey={item.color_key} />
                          <span className="font-semibold text-sm text-[#3B312B] truncate">{item.name}</span>
                        </div>
                        <span className="text-xs font-bold text-[#9A3A3A] shrink-0">
                          👎 {item.dislike_count} / 共 {item.total_ratings} 评
                        </span>
                      </div>
                      {item.recent_comments.slice(0, 2).map((cm, ci) => (
                        <p key={ci} className="text-xs text-[#7E5E5C] pl-6">
                          「{cm.comment}」— {cm.author_name}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 高票许愿快捷处理 */}
          <div className="warm-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-[#FBEEE6] text-[#D97745] flex items-center justify-center">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#3B312B]">许愿池管理</h3>
                <p className="text-xs text-[#8D7F75]">点击「采纳并入菜品库」会自动添加到常用菜品库方便下周排菜</p>
              </div>
            </div>

            {data.top_wishes.length === 0 ? (
              <p className="text-sm text-[#9B8C81] py-4 text-center">暂无许愿记录</p>
            ) : (
              <div className="space-y-2.5">
                {data.top_wishes.map((wish) => (
                  <div key={wish.id} className="rounded-xl bg-[#FAF6F0] border border-[#EDE2D4] p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#3B312B]">{wish.dish_name}</span>
                          {wish.category_name && (
                            <CategoryBadge name={wish.category_name} colorKey={wish.color_key} />
                          )}
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C66130]">
                            <Heart className="h-3 w-3 fill-current" />
                            {wish.vote_count} 票
                          </span>
                          {wish.status === 'adopted' && (
                            <span className="rounded-full bg-[#EAF3ED] px-2 py-0.5 text-[10px] font-semibold text-[#3C6C54]">
                              已采纳
                            </span>
                          )}
                          {wish.status === 'declined' && (
                            <span className="rounded-full bg-[#E8E1D8] px-2 py-0.5 text-[10px] font-medium text-[#7A6B60]">
                              已暂缓
                            </span>
                          )}
                        </div>
                        {wish.reason && <p className="text-xs text-[#6B5D53]">{wish.reason}</p>}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={wishNotes[wish.id] ?? ''}
                        onChange={(e) => setWishNotes((prev) => ({ ...prev, [wish.id]: e.target.value }))}
                        placeholder="写一句厨房备注（公开可见，如：已安排在下周三）"
                        className="warm-input py-1.5 text-xs flex-1"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === `wish-${wish.id}`}
                          onClick={() => handleWishAction(wish, 'adopted', true)}
                          className="warm-btn-sage py-1.5 px-3 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          采纳并入库
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `wish-${wish.id}`}
                          onClick={() => handleWishAction(wish, 'declined', false)}
                          className="warm-btn-secondary py-1.5 px-2.5 text-xs"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          暂缓
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 公开意见回复 */}
          <div className="warm-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-[#EAF3ED] text-[#5D8A73] flex items-center justify-center">
                <MessageSquareHeart className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#3B312B]">意见箱回复</h3>
                <p className="text-xs text-[#8D7F75]">回复会公开展示在意见箱中，让反馈形成温暖闭环</p>
              </div>
            </div>

            {data.recent_feedbacks.length === 0 ? (
              <p className="text-sm text-[#9B8C81] py-4 text-center">暂无意见留言</p>
            ) : (
              <div className="space-y-3">
                {data.recent_feedbacks.map((fb) => (
                  <div key={fb.id} className="rounded-xl bg-[#FAF6F0] border border-[#EDE2D4] p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#8A7B70]">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#EFE6DA] px-2 py-0.5 font-semibold text-[#6E5645]">
                          {fb.topic}
                        </span>
                        <span className="font-medium text-[#52443B]">{fb.author_name}</span>
                        <span>{formatDateTimeShort(fb.created_at)}</span>
                      </div>
                      <span className={fb.status === 'resolved' ? 'text-[#3C6C54] font-semibold' : 'text-[#A06D2A] font-semibold'}>
                        {fb.status === 'resolved' ? '已回复' : '待处理'}
                      </span>
                    </div>

                    <p className="text-sm text-[#3B312B] leading-relaxed">{fb.content}</p>

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={replyDrafts[fb.id] ?? ''}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))}
                        placeholder="输入公开回复内容…"
                        className="warm-input py-1.5 text-xs flex-1"
                      />
                      <button
                        type="button"
                        disabled={busyId === `fb-${fb.id}`}
                        onClick={() => handleReplyFeedback(fb)}
                        className="warm-btn-primary py-1.5 px-3 text-xs shrink-0"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {fb.status === 'resolved' ? '更新回复' : '回复并标记已处理'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
