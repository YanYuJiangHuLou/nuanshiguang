import { useEffect, useState } from 'react';
import { MessageSquareHeart, Send, CheckCircle2, Clock } from 'lucide-react';
import { FEEDBACK_TOPICS, type Feedback } from '../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { getSavedNickname, saveNickname } from '../../lib/clientIdentity.ts';
import { formatDateTimeShort } from '../../lib/week.ts';

interface FeedbackBoxViewProps {
  weekStart: string;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function FeedbackBoxView({ weekStart, onNotify }: FeedbackBoxViewProps) {
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [topicFilter, setTopicFilter] = useState<string>('全部');

  const [topic, setTopic] = useState<string>(FEEDBACK_TOPICS[0]);
  const [content, setContent] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [nickname, setNickname] = useState(() => getSavedNickname());
  const [submitting, setSubmitting] = useState(false);

  const loadFeedbacks = async (selectedTopic: string) => {
    setLoading(true);
    try {
      const res = await api.getFeedbacks({ topic: selectedTopic });
      setFeedbacks(res.feedbacks);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '加载意见箱失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeedbacks(topicFilter);
  }, [topicFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    if (!isAnonymous && nickname.trim()) {
      saveNickname(nickname);
    }
    try {
      const res = await api.createFeedback({
        week_start: weekStart,
        topic,
        content: content.trim(),
        author_name: nickname.trim(),
        is_anonymous: isAnonymous,
      });
      setContent('');
      if (res.feedback && (topicFilter === '全部' || topicFilter === topic)) {
        setFeedbacks((prev) => [res.feedback!, ...prev]);
      } else {
        await loadFeedbacks(topicFilter);
      }
      onNotify('success', '意见已收到，感谢你的真诚反馈！');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 提交意见 */}
      <form onSubmit={handleSubmit} className="warm-card p-4 md:p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-xl bg-[#EAF3ED] text-[#5D8A73] flex items-center justify-center">
            <MessageSquareHeart className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#3B312B]">公开意见箱</h2>
            <p className="text-xs text-[#88796F]">
              关于口味咸淡、分量、营养搭配或食材新鲜度的想法都欢迎留言（支持匿名，全员可见）
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {FEEDBACK_TOPICS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTopic(t)}
              className={`rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                topic === t
                  ? 'bg-[#D97745] border-[#D97745] text-white'
                  : 'bg-[#FAF6F0] border-[#E5D8C7] text-[#66584E] hover:bg-[#F2EAE0]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          maxLength={500}
          required
          placeholder="说说你的建议或夸夸也可以呀～"
          className="warm-input resize-none"
        />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-sm text-[#5A4B42] cursor-pointer">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="h-4 w-4 rounded accent-[#D97745]"
              />
              匿名发布
            </label>
            {!isAnonymous && (
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={20}
                placeholder="你的昵称"
                className="warm-input w-36 py-1.5 text-sm"
              />
            )}
          </div>

          <button type="submit" disabled={submitting || !content.trim()} className="warm-btn-sage text-sm">
            <Send className="h-4 w-4" />
            {submitting ? '发送中…' : '提交意见'}
          </button>
        </div>
      </form>

      {/* 主题筛选 */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 px-0.5">
        {['全部', ...FEEDBACK_TOPICS].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTopicFilter(t)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
              topicFilter === t
                ? 'bg-[#4E423A] border-[#4E423A] text-white'
                : 'bg-[#FFFDF9] border-[#E7DCCE] text-[#73655B] hover:bg-[#F4EDE3]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* 公开意见列表 */}
      {loading ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">正在加载意见记录…</div>
      ) : feedbacks.length === 0 ? (
        <div className="warm-card p-10 text-center text-sm text-[#8F8076]">暂时还没有这个分类的意见～</div>
      ) : (
        <div className="space-y-3">
          {feedbacks.map((fb) => (
            <div key={fb.id} className="warm-card p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#F5ECE1] border border-[#E6D6C3] px-2.5 py-0.5 text-xs font-semibold text-[#6F5847]">
                    {fb.topic}
                  </span>
                  <span className="text-xs font-medium text-[#5A4B42]">{fb.author_name}</span>
                  <span className="text-xs text-[#9C8D82]">{formatDateTimeShort(fb.created_at)}</span>
                </div>

                {fb.status === 'resolved' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3ED] border border-[#C6DEC9] px-2.5 py-0.5 text-[11px] font-semibold text-[#3C6C54]">
                    <CheckCircle2 className="h-3 w-3" />
                    已回复处理
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FDF4E4] border border-[#EFD9B0] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A6520]">
                    <Clock className="h-3 w-3" />
                    待查看
                  </span>
                )}
              </div>

              <p className="text-sm text-[#3B312B] leading-relaxed whitespace-pre-wrap">{fb.content}</p>

              {fb.admin_reply && (
                <div className="rounded-xl bg-[#F4F8F5] border border-[#D8E7DC] px-3.5 py-2.5 text-sm text-[#3C6350] leading-relaxed">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#4D7E66] mb-1">
                    <span>厨房回复</span>
                    {fb.replied_at && <span className="font-normal opacity-80">{formatDateTimeShort(fb.replied_at)}</span>}
                  </div>
                  <p className="whitespace-pre-wrap">{fb.admin_reply}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
