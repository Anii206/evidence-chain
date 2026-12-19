import { motion } from 'framer-motion';
import {
  AlertTriangle,
  FlaskConical,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

const VARIANT_META = {
  sealed: {
    className: 'stamp--sealed',
    defaultLabel: 'SEALED',
    rotate: -2.2,
    Icon: Lock,
  },
  verified: {
    className: 'stamp--verified',
    defaultLabel: 'VERIFIED',
    rotate: -2.4,
    Icon: ShieldCheck,
  },
  tampered: {
    className: 'stamp--tampered',
    defaultLabel: 'TAMPERED',
    rotate: -2.8,
    Icon: ShieldAlert,
  },
  transfer: {
    className: 'stamp--transfer',
    defaultLabel: 'TRANSFER',
    rotate: -1.8,
    Icon: AlertTriangle,
  },
  simulation: {
    className: 'stamp--simulation',
    defaultLabel: 'SIMULATION — SYNTHETIC DATA ONLY',
    rotate: 0,
    Icon: FlaskConical,
  },
};

export default function StampBadge({
  variant = 'verified',
  children,
  showIcon = true,
  className = '',
  animateSlam = true,
}) {
  const meta = VARIANT_META[variant] || VARIANT_META.verified;
  const Icon = meta.Icon;

  if (!animateSlam) {
    return (
      <span
        className={`stamp ${meta.className} ${className}`.trim()}
        style={{ transform: `rotate(${meta.rotate}deg)` }}
      >
        {showIcon && <Icon size={12} strokeWidth={2.25} aria-hidden="true" />}
        <span>{children ?? meta.defaultLabel}</span>
      </span>
    );
  }

  return (
    <motion.span
      className={`stamp ${meta.className} ${className}`.trim()}
      initial={{
        scale: 1.35,
        opacity: 0,
        rotate: meta.rotate - 3.5,
      }}
      animate={{
        scale: 1,
        opacity: 1,
        rotate: meta.rotate,
      }}
      transition={{
        type: 'spring',
        stiffness: 560,
        damping: 24,
        mass: 0.65,
      }}
    >
      {showIcon && <Icon size={12} strokeWidth={2.25} aria-hidden="true" />}
      <span>{children ?? meta.defaultLabel}</span>
    </motion.span>
  );
}
