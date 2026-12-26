import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastState {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastProps {
  toast: ToastState | null;
  onClose: () => void;
}

export function Toast({ toast, onClose }: ToastProps) {
  if (!toast) return null;

  const styles = {
    success: 'bg-[#3F6B56] text-white border-[#345947]',
    error: 'bg-[#B94C4C] text-white border-[#A13E3E]',
    info: 'bg-[#4A3F38] text-white border-[#3D332D]',
  }[toast.type];

  const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;

  return (
    <div className="fixed top-4 left-1/2 z-50 -translate-x-1/2 px-4 w-full max-w-md pointer-events-none">
      <div
        className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg ${styles}`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1 leading-snug">{toast.message}</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 opacity-80 hover:opacity-100 cursor-pointer"
          aria-label="关闭提示"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
