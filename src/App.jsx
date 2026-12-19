import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import CopyToast from './components/CopyToast.jsx';
import Header from './components/Header.jsx';
import IntakePanel from './components/IntakePanel.jsx';
import LedgerPanel from './components/LedgerPanel.jsx';
import PrintableCertificate from './components/PrintableCertificate.jsx';
import StampBadge from './components/StampBadge.jsx';
import VerifyPanel from './components/VerifyPanel.jsx';
import { getBuiltInSampleBytes } from './lib/sampleFiles.js';
import { loadLedger, resetDemoData } from './lib/store.js';

export default function App() {
  const [blocks, setBlocks] = useState([]);
  const [activeTab, setActiveTab] = useState('intake');
  const [ledgerVerdict, setLedgerVerdict] = useState(null);
  const [scanState, setScanState] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [toast, setToast] = useState(null);
  const [verifySignal, setVerifySignal] = useState(0);
  const [printFocusExhibit, setPrintFocusExhibit] = useState(null);

  const toastTimerRef = useRef(null);
  const scanTimerRef = useRef(null);
  const exhibitBytesRef = useRef(new Map());

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 2200);
  }, []);

  const cacheExhibitBytes = useCallback((fileHash, bytes, mimeType) => {
    if (!fileHash || !bytes) return;
    exhibitBytesRef.current.set(fileHash, { bytes, mimeType });
  }, []);

  const getExhibitBytes = useCallback((exhibit) => {
    if (!exhibit) return null;
    const cached = exhibitBytesRef.current.get(exhibit.fileHash);
    if (cached) return cached;
    return getBuiltInSampleBytes(exhibit.fileName);
  }, []);

  const clearScanTimers = useCallback(() => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      clearScanTimers();
    };
  }, [clearScanTimers]);

  // Global keyboard shortcuts: [1] Intake, [2] Verify, [3] Ledger, [V] Verify Chain
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === '1') {
        setActiveTab('intake');
      } else if (e.key === '2') {
        setActiveTab('verify');
      } else if (e.key === '3') {
        setActiveTab('ledger');
      } else if (e.key === 'v' || e.key === 'V') {
        setVerifySignal((n) => n + 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const hydrateLedger = useCallback(
    async (loaderFn) => {
      try {
        setLoadError(null);
        clearScanTimers();
        setScanState(null);
        const data = await loaderFn();
        setBlocks(data);
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Failed to initialize ledger.'
        );
      }
    },
    [clearScanTimers]
  );

  useEffect(() => {
    hydrateLedger(loadLedger);
  }, [hydrateLedger]);

  const handleBlocksMutated = useCallback(
    (nextBlocks) => {
      clearScanTimers();
      setScanState(null);
      setBlocks(nextBlocks);
    },
    [clearScanTimers]
  );

  const handleResetDemo = () => {
    hydrateLedger(resetDemoData);
    showToast('Demo vault restored');
  };

  const handleScanTrigger = useCallback(
    (verdict) => {
      clearScanTimers();
      if (!blocks.length) {
        setScanState(null);
        return;
      }

      const limit = verdict.valid
        ? blocks.length - 1
        : Math.min(verdict.brokenIndex ?? 0, blocks.length - 1);

      let current = 0;
      const runId = Date.now();

      setScanState({
        runId,
        activeIndex: 0,
        limit,
        valid: verdict.valid,
        brokenIndex: verdict.brokenIndex,
        finished: limit === 0,
      });

      showToast(
        verdict.valid
          ? `Chain intact (${verdict.checkedCount}/${verdict.totalBlocks} blocks)`
          : `Chain broken at Block #${verdict.brokenIndex ?? 0}`
      );

      if (limit === 0) return;

      const stepMs = Math.max(55, Math.min(115, Math.floor(340 / limit)));
      scanTimerRef.current = setInterval(() => {
        current += 1;
        const done = current >= limit;
        setScanState({
          runId,
          activeIndex: current,
          limit,
          valid: verdict.valid,
          brokenIndex: verdict.brokenIndex,
          finished: done,
        });
        if (done) {
          clearScanTimers();
        }
      }, stepMs);
    },
    [blocks.length, clearScanTimers, showToast]
  );

  const handlePrintCertificate = useCallback(
    (focusExhibit = null) => {
      setPrintFocusExhibit(focusExhibit);
      showToast('Preparing forensic Chain-of-Custody PDF');
      requestAnimationFrame(() => {
        setTimeout(() => {
          window.print();
        }, 60);
      });
    },
    [showToast]
  );

  const brokenIndex =
    ledgerVerdict && !ledgerVerdict.valid ? ledgerVerdict.brokenIndex : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="dossier-shell no-print">
        <Header
          blocks={blocks}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onResetDemo={handleResetDemo}
          onVerdictChange={setLedgerVerdict}
          onScanTrigger={handleScanTrigger}
          verifySignal={verifySignal}
        />

        {loadError && (
          <section
            className="panel reg-card"
            style={{
              marginBottom: '20px',
              borderColor: 'var(--verdict-tampered)',
            }}
          >
            <div className="panel-body">
              <StampBadge variant="tampered">INITIALIZATION ERROR</StampBadge>
              <p className="mono" style={{ marginTop: '10px', marginBottom: 0 }}>
                {loadError}
              </p>
            </div>
          </section>
        )}

        <main>
          <AnimatePresence mode="wait">
            {activeTab === 'intake' && (
              <motion.div
                key="tab-intake"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
              >
                <IntakePanel
                  blocks={blocks}
                  onBlockSealed={handleBlocksMutated}
                  onCacheBytes={cacheExhibitBytes}
                  onPrintCertificate={handlePrintCertificate}
                  onNotify={showToast}
                />
              </motion.div>
            )}

            {activeTab === 'verify' && (
              <motion.div
                key="tab-verify"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
              >
                <VerifyPanel
                  blocks={blocks}
                  onBlockLogged={handleBlocksMutated}
                  getExhibitBytes={getExhibitBytes}
                  onNotify={showToast}
                />
              </motion.div>
            )}

            {activeTab === 'ledger' && (
              <motion.div
                key="tab-ledger"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
              >
                <LedgerPanel
                  blocks={blocks}
                  onBlocksChange={handleBlocksMutated}
                  onResetDemo={handleResetDemo}
                  brokenIndex={brokenIndex}
                  scanState={scanState}
                  onPrintCertificate={() => handlePrintCertificate(null)}
                  onNotify={showToast}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <CopyToast toast={toast} />
      </div>

      <footer className="status-footer no-print" aria-label="Workstation status">
        <div className="status-footer-inner">
          <div>
            <span className="status-dot" aria-hidden="true" />
            <span>
              SYS: READY // CRYPTO: WEB-CRYPTO SHA-256 // STORAGE: LOCAL //
              MODE: SIMULATION
            </span>
          </div>
          <span>[1] INTAKE  [2] VERIFY  [3] LEDGER  [V] VERIFY CHAIN</span>
        </div>
      </footer>

      <PrintableCertificate
        blocks={blocks}
        focusExhibit={printFocusExhibit}
        verdict={ledgerVerdict}
      />
    </MotionConfig>
  );
}
