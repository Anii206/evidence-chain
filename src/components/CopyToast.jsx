import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';

export default function CopyToast({ toasts = [] }) {
  return (
    <div
      className="toast-dock"
      aria-live="polite"
      aria-atomic="false"
      style={{ display: 'grid', gap: '8px', justifyItems: 'end' }}
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            className="forensic-toast reg-card"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <Check
              size={14}
              style={{ color: 'var(--verdict-verified)' }}
              aria-hidden="true"
            />
            <span>{toast.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
