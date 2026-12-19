import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Command,
  FileText,
  Lock,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { verifyChain } from '../lib/crypto.js';
import { ROLES } from '../lib/roles.js';
import AnimatedNumber from './AnimatedNumber.jsx';
import StampBadge from './StampBadge.jsx';

export const TABS = [
  { id: 'intake', label: '01 / INTAKE' },
  { id: 'verify', label: '02 / VERIFY' },
  { id: 'ledger', label: '03 / LEDGER' },
];

const HEADER_BOOT_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
    },
  },
};

const HEADER_BOOT_ITEM = {
  hidden: { opacity: 0, y: -6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.24,
      ease: [0.22, 1, 0.36, 1],
    },
  },
};

export default function Header({
  blocks = [],
  activeTab,
  onTabChange,
  roleId,
  onRoleChange,
  theme = 'dark',
  onToggleTheme,
  onOpenPalette,
  onOpenSpec,
  onResetDemo,
  onVerdictChange,
  onScanTrigger,
  verifySignal = 0,
}) {
  const [verdict, setVerdict] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const verifyingMutexRef = useRef(false);

  const updateVerdict = (nextVerdict) => {
    setVerdict(nextVerdict);
    if (onVerdictChange) {
      onVerdictChange(nextVerdict);
    }
  };

  useEffect(() => {
    updateVerdict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks]);

  useEffect(() => {
    if (verifySignal > 0) {
      handleVerifyLedger();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verifySignal]);

  const totalExhibits = new Set(
    blocks.map((b) => `${b.caseId || ''}::${b.exhibitId || ''}`)
  ).size;

  const handleVerifyLedger = async () => {
    if (verifyingMutexRef.current) return;
    verifyingMutexRef.current = true;
    setIsVerifying(true);
    try {
      const result = await verifyChain(blocks);
      const nextVerdict = {
        ...result,
        totalBlocks: blocks.length,
        checkedAt: new Date().toISOString(),
      };
      updateVerdict(nextVerdict);
      if (onScanTrigger) {
        onScanTrigger(nextVerdict);
      }
    } catch (err) {
      const errVerdict = {
        valid: false,
        checkedCount: 0,
        brokenIndex: 0,
        totalBlocks: blocks.length,
        reason:
          err instanceof Error ? err.message : 'Unexpected verification failure.',
        checkedAt: new Date().toISOString(),
      };
      updateVerdict(errVerdict);
      if (onScanTrigger) {
        onScanTrigger(errVerdict);
      }
    } finally {
      verifyingMutexRef.current = false;
      setIsVerifying(false);
    }
  };

  return (
    <>
      <motion.header
        className="dossier-header"
        variants={HEADER_BOOT_CONTAINER}
        initial="hidden"
        animate="visible"
      >
        <motion.div className="header-top" variants={HEADER_BOOT_ITEM}>
          <div className="header-brand">
            <h1 className="header-wordmark">
              <Lock size={16} strokeWidth={2.25} aria-hidden="true" />
              <span>EVIDENCECHAIN // FOR01</span>
            </h1>
            <span className="vault-online-pill" aria-label="Vault status online">
              <span className="vault-online-dot" aria-hidden="true" />
              <span>VAULT ONLINE</span>
            </span>
            <StampBadge variant="simulation" animateSlam={false}>
              SIMULATION — SYNTHETIC DATA ONLY
            </StampBadge>
          </div>

          <div className="header-actions">
            {/* Simulated Role-Based Access Switcher */}
            <div
              className="role-switcher"
              role="radiogroup"
              aria-label="Simulated operator role"
            >
              {ROLES.map((role) => {
                const isSelected = roleId === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    title={role.shortDesc}
                    className={`role-btn ${isSelected ? 'role-btn--active' : ''}`}
                    onClick={() => onRoleChange && onRoleChange(role.id)}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="activeRolePill"
                        className="role-pill-bg"
                        transition={{
                          type: 'spring',
                          stiffness: 460,
                          damping: 34,
                        }}
                      />
                    )}
                    <span className="role-btn-label">{role.label}</span>
                  </button>
                );
              })}
            </div>

            {onToggleTheme && (
              <button
                type="button"
                className="cmd-k-btn"
                onClick={onToggleTheme}
                aria-label={
                  theme === 'dark'
                    ? 'Switch to Soft Warm Stone theme'
                    : 'Switch to Matte Graphite theme'
                }
                title={
                  theme === 'dark'
                    ? 'Switch to Soft Warm Stone theme'
                    : 'Switch to Matte Graphite theme'
                }
              >
                <AnimatePresence mode="wait" initial={false}>
                  {theme === 'light' ? (
                    <motion.span
                      key="icon-moon"
                      initial={{ rotate: -55, scale: 0.65, opacity: 0 }}
                      animate={{ rotate: 0, scale: 1, opacity: 1 }}
                      exit={{ rotate: 55, scale: 0.65, opacity: 0 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      style={{ display: 'inline-flex', alignItems: 'center' }}
                    >
                      <Moon size={13} aria-hidden="true" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="icon-sun"
                      initial={{ rotate: -55, scale: 0.65, opacity: 0 }}
                      animate={{ rotate: 0, scale: 1, opacity: 1 }}
                      exit={{ rotate: 55, scale: 0.65, opacity: 0 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      style={{ display: 'inline-flex', alignItems: 'center' }}
                    >
                      <Sun size={13} aria-hidden="true" />
                    </motion.span>
                  )}
                </AnimatePresence>
                <span>{theme === 'dark' ? 'STONE' : 'GRAPHITE'}</span>
              </button>
            )}

            {onOpenSpec && (
              <button
                type="button"
                className="cmd-k-btn"
                onClick={onOpenSpec}
                title="Open System Spec & 30-Second Judge Demo Brief"
              >
                <FileText size={12} aria-hidden="true" />
                <span>[ SPEC / BRIEF ]</span>
              </button>
            )}

            {onOpenPalette && (
              <button
                type="button"
                className="cmd-k-btn"
                onClick={onOpenPalette}
                title="Open Forensic Command Palette (Ctrl+K)"
              >
                <Command size={12} aria-hidden="true" />
                <span>Ctrl+K</span>
              </button>
            )}

            <div className="header-stats" aria-label="Vault statistics">
              <div className="header-stat">
                <span className="header-stat-label">Total Exhibits</span>
                <span className="header-stat-value">
                  <AnimatedNumber value={totalExhibits} />
                </span>
              </div>
              <div className="header-stat">
                <span className="header-stat-label">Custody Blocks</span>
                <span className="header-stat-value">
                  <AnimatedNumber value={blocks.length} />
                </span>
              </div>
            </div>

            <motion.button
              type="button"
              className="btn btn-verify"
              onClick={handleVerifyLedger}
              disabled={isVerifying}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
            >
              <ShieldCheck size={14} strokeWidth={2.25} aria-hidden="true" />
              <span>{isVerifying ? 'Verifying...' : 'Verify Full Ledger'}</span>
            </motion.button>
          </div>
        </motion.div>

        <motion.div className="tab-bar" variants={HEADER_BOOT_ITEM}>
          <nav className="tab-list" role="tablist" aria-label="Workspace sections">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`tab-btn ${isActive ? 'tab-btn--active' : ''}`}
                  onClick={() => onTabChange(tab.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-indicator"
                      className="tab-indicator"
                      transition={{
                        type: 'spring',
                        stiffness: 460,
                        damping: 34,
                      }}
                    />
                  )}
                  <span className="tab-btn-label">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {onResetDemo && (
            <button
              type="button"
              className="btn"
              onClick={onResetDemo}
              title="Reset ledger to initial demo case"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Reset Demo</span>
            </button>
          )}
        </motion.div>
      </motion.header>

      <AnimatePresence mode="wait">
        {verdict && (
          <motion.div
            key={`${verdict.checkedAt}-${verdict.valid}`}
            role="status"
            aria-live="polite"
            className={`verdict-banner reg-card ${
              verdict.valid ? 'verdict-banner--intact' : 'verdict-banner--tampered'
            }`}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <div className="verdict-banner-main">
              <StampBadge variant={verdict.valid ? 'verified' : 'tampered'}>
                {verdict.valid ? 'INTACT' : 'CORRUPTED'}
              </StampBadge>

              {verdict.valid ? (
                <span
                  className="verdict-banner-text"
                  style={{ color: 'var(--verdict-verified)' }}
                >
                  CHAIN INTACT — {verdict.checkedCount}/{verdict.totalBlocks}{' '}
                  BLOCKS VERIFIED
                </span>
              ) : (
                <div style={{ display: 'grid', gap: '2px' }}>
                  <span
                    className="verdict-banner-text"
                    style={{ color: 'var(--verdict-tampered)' }}
                  >
                    CHAIN CORRUPTED AT BLOCK #{verdict.brokenIndex ?? 0}
                  </span>
                  {verdict.reason && (
                    <span className="verdict-banner-reason">{verdict.reason}</span>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span className="mono muted" style={{ fontSize: '11px' }}>
                {verdict.checkedAt}
              </span>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 7px' }}
                onClick={() => updateVerdict(null)}
                aria-label="Dismiss verification banner"
              >
                <X size={12} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
