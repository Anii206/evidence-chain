import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileText,
  GitFork,
  Layers,
  Play,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import StampBadge from './StampBadge.jsx';

export default function SpecModal({ isOpen, onClose, onNavigateTab }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const jumpTo = (tabId) => {
    if (onNavigateTab) {
      onNavigateTab(tabId);
    }
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="spec-root"
          role="dialog"
          aria-modal="true"
          aria-label="EvidenceChain System Specification and Judge Brief"
        >
          <motion.div
            className="palette-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
          />

          <motion.div
            className="spec-modal reg-card"
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{
              type: 'spring',
              stiffness: 440,
              damping: 32,
            }}
          >
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <FileText size={14} className="muted" aria-hidden="true" />
                <h2 className="panel-title">
                  EVIDENCECHAIN // FOR01 — SYSTEM SPEC &amp; JUDGE BRIEF
                </h2>
                <StampBadge variant="simulation" animateSlam={false}>
                  DECODEP HACKDAY 2.0
                </StampBadge>
              </div>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 8px' }}
                onClick={onClose}
                aria-label="Close system brief"
              >
                <X size={13} />
              </button>
            </div>

            <div className="spec-body">
              <div className="spec-grid">
                <section className="meta-cell spec-card">
                  <div className="spec-card-head">
                    <GitFork size={13} style={{ color: 'var(--verdict-verified)' }} />
                    <span>01 // CRYPTOGRAPHIC ARCHITECTURE</span>
                  </div>
                  <p className="spec-copy">
                    Client-side Web Crypto <span className="mono">SHA-256</span>{' '}
                    digests raw file bytes in-browser, chains records via
                    canonical sorted-key JSON <span className="mono">blockHash</span>{' '}
                    linkage, aggregates exhibits into a live{' '}
                    <strong>Case Merkle Root</strong>, and verifies digests with
                    constant-time <span className="mono">timingSafeEqualHex()</span>.
                  </p>
                </section>

                <section className="meta-cell spec-card">
                  <div className="spec-card-head">
                    <ShieldCheck size={13} style={{ color: 'var(--verdict-verified)' }} />
                    <span>02 // SECURITY &amp; VERIFICATION</span>
                  </div>
                  <p className="spec-copy">
                    Hardened with strict <span className="mono">CSP</span> (zero{' '}
                    <span className="mono">unsafe-eval</span>, zero external
                    exfiltration), RFC-4180 CSV formula-injection neutralization,
                    50 MB / race-condition file guards, React{' '}
                    <span className="mono">ErrorBoundary</span>, and Vitest NIST
                    SHA-256 vector tests.
                  </p>
                </section>

                <section className="meta-cell spec-card">
                  <div className="spec-card-head">
                    <Scale size={13} style={{ color: 'var(--verdict-transfer)' }} />
                    <span>03 // REAL-WORLD ADMISSIBILITY</span>
                  </div>
                  <p className="spec-copy">
                    Modeled after digital evidence integrity workflows aligned
                    with <strong>ISO/IEC 27037</strong> handling guidelines and{' '}
                    <strong>BSA Section 63</strong> electronic record
                    certification principles, producing printable Chain-of-Custody
                    Certificates with Merkle Root attestation.
                  </p>
                </section>

                <section className="meta-cell spec-card">
                  <div className="spec-card-head">
                    <Layers size={13} style={{ color: 'var(--verdict-transfer)' }} />
                    <span>04 // SCALABILITY ROADMAP (B2B / B2G)</span>
                  </div>
                  <p className="spec-copy">
                    Modular architecture scales cleanly from local vault to
                    immutable <strong>WORM cloud storage</strong> (S3 Object Lock),{' '}
                    <strong>RFC 3161</strong> trusted timestamping authorities,
                    and <strong>WebAuthn / FIDO2</strong> hardware-key custodian
                    signatures.
                  </p>
                </section>
              </div>

              {/* 30-Second Judge Demo Checklist */}
              <section className="spec-demo-box">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                    marginBottom: '10px',
                  }}
                >
                  <div className="spec-card-head" style={{ marginBottom: 0 }}>
                    <Play size={12} style={{ color: 'var(--verdict-verified)' }} />
                    <span>RUN 30-SECOND JUDGE DEMO</span>
                  </div>
                  <span className="mono muted" style={{ fontSize: '10px' }}>
                    SHORTCUTS: [1] INTAKE • [2] VERIFY • [3] LEDGER • [V] VERIFY CHAIN
                  </span>
                </div>

                <ol className="spec-steps">
                  <li>
                    <button
                      type="button"
                      className="spec-step-link"
                      onClick={() => jumpTo('intake')}
                    >
                      01 / INTAKE
                    </button>
                    <span>
                      Click <strong>+ Load Sample: server_access_excerpt.csv</strong>,
                      inspect its Hex/Entropy dump, and click{' '}
                      <strong>Seal Exhibit to Vault</strong>.
                    </span>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="spec-step-link"
                      onClick={() => jumpTo('verify')}
                    >
                      02 / VERIFY
                    </button>
                    <span>
                      Click <strong>Test Tampered File (1 Byte Altered)</strong>{' '}
                      to observe the ~50% SHA-256 bit-flip avalanche and crimson
                      nibble diff, then log <span className="mono">VERIFICATION_FAIL</span>.
                    </span>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="spec-step-link"
                      onClick={() => jumpTo('ledger')}
                    >
                      03 / LEDGER
                    </button>
                    <span>
                      Inspect the <strong>Merkle Root Proof</strong>, click{' '}
                      <strong>Simulate Tamper</strong>, then click{' '}
                      <strong>Verify Full Ledger</strong> (or press{' '}
                      <span className="mono">V</span>) to watch the sequential
                      scan halt on Block #0.
                    </span>
                  </li>
                </ol>
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
