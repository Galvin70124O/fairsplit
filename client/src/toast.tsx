import { createContext, ReactNode, useCallback, useContext, useRef, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";

type Tone = "success" | "error";
/** An optional button in the toast, e.g. "View" to open what was just saved. */
type Action = { label: string; onClick: () => void };
type Toast = { id: number; message: string; tone: Tone; action?: Action };
const ToastContext = createContext<(message: string, tone?: Tone, action?: Action) => void>(() => {});

/** Short confirmation after save/delete/payment actions. Announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = (id: number) => setToasts(t => t.filter(x => x.id !== id));
  const show = useCallback((message: string, tone: Tone = "success", action?: Action) => {
    const id = next.current++;
    setToasts(t => [...t.slice(-2), { id, message, tone, action }]);
    // Errors and toasts with a button stay longer, so there's time to read or press it.
    setTimeout(() => dismiss(id), tone === "error" || action ? 6000 : 3500);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.tone === "error" ? <CircleAlert size={18} aria-hidden="true" /> : <CircleCheck size={18} aria-hidden="true" />}
            <span>{t.message}</span>
            {t.action && <button className="toast-action" onClick={() => { dismiss(t.id); t.action!.onClick(); }}>{t.action.label}</button>}
            <button className="icon-btn ghost" onClick={() => dismiss(t.id)} aria-label="Dismiss"><X size={16} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
