import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'warning' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const toneClasses =
    toast.tone === 'error'
      ? 'bg-[#3b1115] border-red-600/60 text-red-100'
      : toast.tone === 'warning'
      ? 'bg-[#2b1b06] border-amber-500/60 text-amber-100'
      : 'bg-[#0c2618] border-green-600/60 text-green-100';

  const Icon = toast.tone === 'success' ? CheckCircle2 : AlertTriangle;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-lg border shadow-xl max-w-md transition-all duration-150 ${toneClasses}`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="text-sm font-medium leading-snug">{toast.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ml-1 p-1 rounded hover:bg-white/10 transition-colors shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
