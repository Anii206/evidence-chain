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
    Icon: Lock,
  },
  verified: {
    className: 'stamp--verified',
    defaultLabel: 'VERIFIED',
    Icon: ShieldCheck,
  },
  tampered: {
    className: 'stamp--tampered',
    defaultLabel: 'TAMPERED',
    Icon: ShieldAlert,
  },
  transfer: {
    className: 'stamp--transfer',
    defaultLabel: 'TRANSFER',
    Icon: AlertTriangle,
  },
  simulation: {
    className: 'stamp--simulation',
    defaultLabel: 'SIMULATION — SYNTHETIC DATA ONLY',
    Icon: FlaskConical,
  },
};

export default function StampBadge({
  variant = 'verified',
  children,
  showIcon = true,
  className = '',
}) {
  const meta = VARIANT_META[variant] || VARIANT_META.verified;
  const Icon = meta.Icon;

  return (
    <span className={`stamp ${meta.className} ${className}`.trim()}>
      {showIcon && <Icon size={12} strokeWidth={2.25} aria-hidden="true" />}
      <span>{children ?? meta.defaultLabel}</span>
    </span>
  );
}
