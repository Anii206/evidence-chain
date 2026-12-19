import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import CommandPalette from './components/CommandPalette.jsx';
import CopyToast from './components/CopyToast.jsx';
import Header from './components/Header.jsx';
import HexDrawer from './components/HexDrawer.jsx';
import IntakePanel from './components/IntakePanel.jsx';
import LedgerPanel from './components/LedgerPanel.jsx';
import PrintableCertificate from './components/PrintableCertificate.jsx';
import SpecModal from './components/SpecModal.jsx';
import StampBadge from './components/StampBadge.jsx';
import VerifyPanel from './components/VerifyPanel.jsx';
import { getRoleConfig } from './lib/roles.js';
import { getBuiltInSampleBytes } from './lib/sampleFiles.js';
import {
  exportLedgerCSV,
  exportLedgerJSON,
  loadLedger,
  resetDemoData,
  saveLedger,
  setStorageWarningHandler,
} from './lib/store.js';

const THEME_STORAGE_KEY = 'evidencechain_v2_theme';

function readInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'dark';
}

export default function App() {
  const [blocks, setBlocks] = useState([]);
  const [activeTab, setActiveTab] = useState('intake');
  const [roleId, setRoleId] = useState('field_officer');
  const [theme, setTheme] = useState(readInitialTheme);
  const [ledgerVerdict, setLedgerVerdict] = useState(null);
  const [scanState, setScanState] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [toast, setToast] = useState(null);
  const [verifySignal, setVerifySignal] = useState(0);
  const [printFocusExhibit, setPrintFocusExhibit] = useState(null);
  const [hexInspection, setHexInspection] = useState(null);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isSpecOpen, setIsSpecOpen] = useState(false);
  const [jumpBlockRequest, setJumpBlockRequest] = useState(null);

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
    setStorageWarningHandler(showToast);
    return () => {
      setStorageWarningHandler(null);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      clearScanTimers();
    };
  }, [clearScanTimers, showToast]);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K Command Palette + [1] [2] [3] [V]
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
        return;
      }

      if (isPaletteOpen || hexInspection || isSpecOpen) return;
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
  }, [isPaletteOpen, hexInspection, isSpecOpen]);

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

  const handleRoleChange = useCallback(
    (nextRoleId) => {
      setRoleId(nextRoleId);
      const cfg = getRoleConfig(nextRoleId);
      showToast(`Role switched: ${cfg.label}`);
    },
    [showToast]
  );

  const handleResetDemo = useCallback(() => {
    hydrateLedger(resetDemoData);
    showToast('Demo vault restored');
  }, [hydrateLedger, showToast]);

  const handleSimulateTamperFromPalette = useCallback(() => {
    const cfg = getRoleConfig(roleId);
    if (!cfg.canSimulateTamper || blocks.length === 0) return;
    const mutated = blocks.map((b, idx) =>
      idx === 0
        ? {
            ...b,
            notes: `${b.notes || ''} [TAMPERED: unauthorized alteration]`,
          }
        : b
    );
    saveLedger(mutated);
    handleBlocksMutated(mutated);
    showToast('Tamper injected at Block #0 (hash unchanged)');
  }, [blocks, handleBlocksMutated, roleId, showToast]);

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

      const stepMs = limit > 6 ? Math.max(75, Math.floor(720 / limit)) : 120;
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

  const handleJumpToBlock = useCallback((index) => {
    setActiveTab('ledger');
    setJumpBlockRequest({ index, nonce: Date.now() });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access restrictions
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      showToast(
        next === 'dark'
          ? 'Theme: Matte Graphite Workstation'
          : 'Theme: Soft Warm Stone'
      );
      return next;
    });
  }, [showToast]);

  const brokenIndex =
    ledgerVerdict && !ledgerVerdict.valid ? ledgerVerdict.brokenIndex : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="dossier-shell no-print">
        <Header
          blocks={blocks}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          roleId={roleId}
          onRoleChange={handleRoleChange}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenPalette={() => setIsPaletteOpen(true)}
          onOpenSpec={() => setIsSpecOpen(true)}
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
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                <IntakePanel
                  blocks={blocks}
                  roleId={roleId}
                  onBlockSealed={handleBlocksMutated}
                  onCacheBytes={cacheExhibitBytes}
                  onInspectBytes={setHexInspection}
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
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                <VerifyPanel
                  blocks={blocks}
                  roleId={roleId}
                  onBlockLogged={handleBlocksMutated}
                  getExhibitBytes={getExhibitBytes}
                  onInspectBytes={setHexInspection}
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
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                <LedgerPanel
                  blocks={blocks}
                  roleId={roleId}
                  onBlocksChange={handleBlocksMutated}
                  onResetDemo={handleResetDemo}
                  brokenIndex={brokenIndex}
                  scanState={scanState}
                  jumpBlockRequest={jumpBlockRequest}
                  onPrintCertificate={() => handlePrintCertificate(null)}
                  onNotify={showToast}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <CopyToast toast={toast} />
      </div>

      <HexDrawer
        inspection={hexInspection}
        onClose={() => setHexInspection(null)}
      />

      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        blocks={blocks}
        roleId={roleId}
        onSelectRole={handleRoleChange}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onNavigateTab={setActiveTab}
        onVerifyFullLedger={() => setVerifySignal((n) => n + 1)}
        onExportJSON={() => {
          exportLedgerJSON(blocks);
          showToast('JSON manifest exported');
        }}
        onExportCSV={() => {
          exportLedgerCSV(blocks);
          showToast('CSV custody log exported');
        }}
        onPrintCertificate={() => handlePrintCertificate(null)}
        onSimulateTamper={handleSimulateTamperFromPalette}
        onResetDemo={handleResetDemo}
        onJumpToBlock={handleJumpToBlock}
      />

      <SpecModal
        isOpen={isSpecOpen}
        onClose={() => setIsSpecOpen(false)}
        onNavigateTab={setActiveTab}
      />

      <footer className="status-footer no-print" aria-label="Workstation status">
        <div className="status-footer-inner">
          <div>
            <span className="status-dot" aria-hidden="true" />
            <span>
              SYS: READY // CRYPTO: WEB-CRYPTO SHA-256 // STORAGE: LOCAL //
              MODE: SIMULATION
            </span>
          </div>
          <span>[1] INTAKE  [2] VERIFY  [3] LEDGER  [V] VERIFY  [CTRL+K] PALETTE</span>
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
