import { useEffect, useState } from 'react';
import { Lock, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { verifyChain } from '../lib/crypto.js';
import StampBadge from './StampBadge.jsx';

export const TABS = [
  { id: 'intake', label: '01 / INTAKE' },
  { id: 'verify', label: '02 / VERIFY' },
  { id: 'ledger', label: '03 / LEDGER' },
];

export default function Header({
  blocks = [],
  activeTab,
  onTabChange,
  onResetDemo,
  onVerdictChange,
}) {
  const [verdict, setVerdict] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const updateVerdict = (nextVerdict) => {
    setVerdict(nextVerdict);
    if (onVerdictChange) {
      onVerdictChange(nextVerdict);
    }
  };

  // Clear stale verification banner whenever the ledger mutates
  useEffect(() => {
    updateVerdict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks]);

  const totalExhibits = new Set(
    blocks.map((b) => `${b.caseId || ''}::${b.exhibitId || ''}`)
  ).size;

  const handleVerifyLedger = async () => {
    setIsVerifying(true);
    try {
      const result = await verifyChain(blocks);
      updateVerdict({
        ...result,
        totalBlocks: blocks.length,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      updateVerdict({
        valid: false,
        checkedCount: 0,
        brokenIndex: 0,
        totalBlocks: blocks.length,
        reason:
          err instanceof Error ? err.message : 'Unexpected verification failure.',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <>
      <header className="dossier-header">
        <div className="header-top">
          <div className="header-brand">
            <h1 className="header-wordmark">
              <Lock size={16} strokeWidth={2.25} aria-hidden="true" />
              <span>EVIDENCECHAIN // FOR01</span>
            </h1>
            <StampBadge variant="simulation">
              SIMULATION — SYNTHETIC DATA ONLY
            </StampBadge>
          </div>

          <div className="header-actions">
            <div className="header-stats" aria-label="Vault statistics">
              <div className="header-stat">
                <span className="header-stat-label">Total Exhibits</span>
                <span className="header-stat-value">{totalExhibits}</span>
              </div>
              <div className="header-stat">
                <span className="header-stat-label">Custody Blocks</span>
                <span className="header-stat-value">{blocks.length}</span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-verify"
              onClick={handleVerifyLedger}
              disabled={isVerifying}
            >
              <ShieldCheck size={14} strokeWidth={2.25} aria-hidden="true" />
              <span>{isVerifying ? 'Verifying...' : 'Verify Full Ledger'}</span>
            </button>
          </div>
        </div>

        <div className="tab-bar">
          <nav className="tab-list" aria-label="Workspace sections">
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
                  {tab.label}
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
        </div>
      </header>

      {verdict && (
        <div
          role="status"
          aria-live="polite"
          className={`verdict-banner ${
            verdict.valid ? 'verdict-banner--intact' : 'verdict-banner--tampered'
          }`}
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
                CHAIN INTACT — {verdict.checkedCount}/{verdict.totalBlocks} BLOCKS
                VERIFIED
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
        </div>
      )}
    </>
  );
}
