import { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { api } from '../../lib/api.ts';

interface AdminLoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminLoginModal({ open, onClose, onSuccess }: AdminLoginModalProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await api.login(passcode.trim());
      setPasscode('');
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#2C231D]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-[#FFFDF9] border border-[#EADFD1] p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <span className="h-10 w-10 rounded-2xl bg-[#FBEEE6] text-[#D97745] flex items-center justify-center">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-[#3B312B]">管理员入口</h3>
              <p className="text-xs text-[#8D7F75]">仅 2～3 位排菜/做饭负责人使用</p>
            </div>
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

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#7A6B60] mb-1.5">请输入管理口令</label>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="输入口令"
              autoFocus
              className="warm-input text-center tracking-widest text-base"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-[#FBECEB] border border-[#EFCBCA] px-3 py-2 text-xs text-[#A13E3E]">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting || !passcode.trim()} className="warm-btn-primary w-full py-2.5">
            {submitting ? '验证中…' : '进入管理后台'}
          </button>

          <p className="text-[11px] text-center text-[#9A8B80]">
            初始默认口令：<code className="rounded bg-[#F3ECE2] px-1.5 py-0.5 text-[#5A4B42]">123456</code>，进入后台后可在「系统设置」中直接修改
          </p>
        </form>
      </div>
    </div>
  );
}
