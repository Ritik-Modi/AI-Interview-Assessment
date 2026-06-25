'use client'

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useEffect,
} from 'react'

/* ─── Types ─── */
type ToastVariant = 'info' | 'success' | 'warning' | 'error'

interface Toast {
  id: string
  message: string
  variant: ToastVariant
  duration: number
}

interface ToastContextValue {
  toast: (message: string, opts?: { variant?: ToastVariant; duration?: number }) => void
}

/* ─── Context ─── */
const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within <ToastProvider>')
  return ctx
}

/* ─── Provider ─── */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const idRef = useRef(0)

  const toast = useCallback(
    (message: string, opts?: { variant?: ToastVariant; duration?: number }) => {
      const id = String(++idRef.current)
      const variant = opts?.variant ?? 'info'
      const duration = opts?.duration ?? 4000
      setToasts((prev) => [...prev, { id, message, variant, duration }])
    },
    [],
  )

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <ToastContainer toasts={toasts} dismiss={dismiss} />
    </ToastContext.Provider>
  )
}

/* ─── Container ─── */
function ToastContainer({
  toasts,
  dismiss,
}: {
  toasts: Toast[]
  dismiss: (id: string) => void
}) {
  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      style={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} dismiss={dismiss} />
      ))}
    </div>
  )
}

/* ─── Individual Toast ─── */
function ToastItem({
  toast: t,
  dismiss,
}: {
  toast: Toast
  dismiss: (id: string) => void
}) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    // Trigger enter animation
    const frame = requestAnimationFrame(() => setVisible(true))
    const timer = setTimeout(() => {
      setVisible(false)
      setTimeout(() => dismiss(t.id), 200)
    }, t.duration)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [t.id, t.duration, dismiss])

  const variantStyles: Record<ToastVariant, { bg: string; border: string; color: string }> = {
    info: { bg: 'var(--info-bg)', border: 'var(--info-stroke)', color: 'var(--info)' },
    success: { bg: 'var(--success-bg)', border: 'var(--success-stroke)', color: 'var(--success)' },
    warning: { bg: 'var(--warning-bg)', border: 'var(--warning-stroke)', color: 'var(--warning)' },
    error: { bg: 'var(--danger-bg)', border: 'var(--danger-stroke)', color: 'var(--danger)' },
  }

  const v = variantStyles[t.variant]

  return (
    <div
      role="status"
      style={{
        pointerEvents: 'auto',
        padding: '12px 18px',
        borderRadius: 'var(--radius)',
        background: v.bg,
        border: `1px solid ${v.border}`,
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        boxShadow: 'var(--shadow-pop)',
        color: v.color,
        fontSize: 13.5,
        fontFamily: 'var(--font-sans)',
        fontWeight: 500,
        maxWidth: 360,
        transform: visible ? 'translateX(0)' : 'translateX(20px)',
        opacity: visible ? 1 : 0,
        transition: 'transform 0.2s var(--ease-out), opacity 0.2s var(--ease-out)',
        cursor: 'pointer',
      }}
      onClick={() => {
        setVisible(false)
        setTimeout(() => dismiss(t.id), 200)
      }}
    >
      {t.message}
    </div>
  )
}
