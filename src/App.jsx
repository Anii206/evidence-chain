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
import {
  applySimulatedTamper,
  buildCustodyTransferBlock,
  buildGenesisSealBlock,
  buildVerificationBlock,
} from './lib/ledgerActions.js';
import { getRoleConfig } from './lib/roles.js';
import { getBuiltInSampleBytes } from './lib/sampleFiles.js';
import {
  LEDGER_STORAGE_KEY,
  exportLedgerCSV,
  exportLedgerJSON,
  loadLedger,
  parseValidatedLedger,
  resetDemoData,
  saveLedger,
  setStorageWarningHandler,
} from './lib/store.js';

const THEME_STORAGE_KEY = 'evidencechain_v2_theme';
const MAX_VISIBLE_TOASTS = 3;

function readInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'dark';
}

function sanitizeBrowserUrl() {
  if (typeof window === 'undefined') return;
  try {
    const { pathname, search, hash } = window.location;
    if (pathname !== '/' || search !== '' || hash !== '') {
      window.history.replaceState(null, '', '/');
    }
  } catch {
    // Ignore if history API is restricted
  }
}

export default function App() {
  const [blocks, setBlocks] = useState([]);
  const [activeTab, setActiveTab] = useState('intake');
  const [roleId, setRoleId] = useState('field_officer');
  const [theme, setTheme] = useState(readInitialTheme);
  const [ledgerVerdict, setLedgerVerdict] = useState(null);
  const [scanState, setScanState] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [verifySignal, setVerifySignal] = useState(0);
  const [printFocusExhibit, setPrintFocusExhibit] = useState(null);
  const [hexInspection, setHexInspection] = useState(null);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isSpecOpen, setIsSpecOpen] = useState(false);
  const [jumpBlockRequest, setJumpBlockRequest] = useState(null);

  const toastTimersRef = useRef(new Map());
  const toastSeqRef = useRef(0);
  const scanTimerRef = useRef(null);
  const exhibitBytesRef = useRef(new Map());
  const blocksRef = useRef([]);
  const hydrateSeqRef = useRef(0);
  const resetMutexRef = useRef(false);
  const exportCooldownRef = useRef(0);
  const tamperCooldownRef = useRef(0);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  // Strict URL Tamper & Route Immunity on mount, popstate, and hashchange
  useEffect(() => {
    sanitizeBrowserUrl();
    const handleRouteChange = () => sanitizeBrowserUrl();
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);
    return () => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('hashchange', handleRouteChange);
    };
  }, []);

  const showToast = useCallback((message) => {
    const id = `${Date.now()}-${++toastSeqRef.current}`;
    setToasts((prev) => {
      const next = [...prev, { id, message }];
      if (next.length > MAX_VISIBLE_TOASTS) {
        const dropped = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
        for (const item of dropped) {
          const timer = toastTimersRef.current.get(item.id);
          if (timer) {
            clearTimeout(timer);
            toastTimersRef.current.delete(item.id);
          }
        }
        return next.slice(-MAX_VISIBLE_TOASTS);
      }
      return next;
    });

    const timer = setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2200);
    toastTimersRef.current.set(id, timer);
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
    const timersMap = toastTimersRef.current;
    return () => {
      setStorageWarningHandler(null);
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
      clearScanTimers();
    };
  }, [clearScanTimers, showToast]);

  // Cross-tab localStorage synchronization
  useEffect(() => {
    const handleStorageSync = (e) => {
      if (e.key === THEME_STORAGE_KEY) {
        if (e.newValue === 'dark' || e.newValue === 'light') {
          setTheme(e.newValue);
        }
        return;
      }
      if (e.key !== LEDGER_STORAGE_KEY) return;
      const valid = parseValidatedLedger(e.newValue);
      if (valid) {
        clearScanTimers();
        setScanState(null);
        blocksRef.current = valid;
        setBlocks(valid);
        showToast('Ledger synced from another tab');
      }
    };

    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, [clearScanTimers, showToast]);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K Command Palette + [1] [2] [3] [V]
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSpecOpen(false);
        setHexInspection(null);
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
      const seq = ++hydrateSeqRef.current;
      try {
        setLoadError(null);
        clearScanTimers();
        setScanState(null);
        const data = await loaderFn();
        if (seq !== hydrateSeqRef.current) return;
        blocksRef.current = data;
        setBlocks(data);
      } catch (err) {
        if (seq !== hydrateSeqRef.current) return;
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

  const commitBlocks = useCallback(
    (nextBlocks) => {
      clearScanTimers();
      setScanState(null);
      blocksRef.current = nextBlocks;
      saveLedger(nextBlocks);
      setBlocks(nextBlocks);
    },
    [clearScanTimers]
  );

  const handleSealExhibit = useCallback(
    async ({ fileMeta, input }) => {
      const { newBlock, nextBlocks } = await buildGenesisSealBlock({
        blocks: blocksRef.current,
        roleId,
        fileMeta,
        input,
      });
      commitBlocks(nextBlocks);
      showToast(`Sealed ${newBlock.exhibitId} at Block #${newBlock.index}`);
      return newBlock;
    },
    [commitBlocks, roleId, showToast]
  );

  const handleAppendTransfer = useCallback(
    async ({ exhibit, input }) => {
      const { newBlock, nextBlocks } = await buildCustodyTransferBlock({
        blocks: blocksRef.current,
        roleId,
        exhibit,
        input,
      });
      commitBlocks(nextBlocks);
      showToast(`Custody transfer logged at Block #${newBlock.index}`);
      return newBlock;
    },
    [commitBlocks, roleId, showToast]
  );

  const handleAppendVerification = useCallback(
    async ({ selectedExhibit, candidateMeta, comparison, auditorName }) => {
      const { newBlock, nextBlocks } = await buildVerificationBlock({
        blocks: blocksRef.current,
        roleId,
        selectedExhibit,
        candidateMeta,
        comparison,
        auditorName,
      });
      commitBlocks(nextBlocks);
      showToast(`${newBlock.eventType} logged at Block #${newBlock.index}`);
      return newBlock;
    },
    [commitBlocks, roleId, showToast]
  );

  const handleSimulateTamper = useCallback(() => {
    const now = Date.now();
    if (now - tamperCooldownRef.current < 200) return false;
    tamperCooldownRef.current = now;

    try {
      const mutated = applySimulatedTamper(blocksRef.current, roleId);
      commitBlocks(mutated);
      showToast('Tamper injected at Block #0 (hash unchanged)');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Tamper simulation blocked');
      return false;
    }
  }, [commitBlocks, roleId, showToast]);

  const handleResetDemo = useCallback(async () => {
    if (resetMutexRef.current) return;
    resetMutexRef.current = true;
    try {
      await hydrateLedger(resetDemoData);
      showToast('Demo vault restored');
    } finally {
      resetMutexRef.current = false;
    }
  }, [hydrateLedger, showToast]);

  const handleRoleChange = useCallback(
    (nextRoleId) => {
      setRoleId(nextRoleId);
      const cfg = getRoleConfig(nextRoleId);
      showToast(`Role switched: ${cfg.label}`);
    },
    [showToast]
  );

  const handleExportJSON = useCallback(() => {
    const now = Date.now();
    if (now - exportCooldownRef.current < 350) return;
    exportCooldownRef.current = now;
    exportLedgerJSON(blocksRef.current);
    showToast('JSON manifest exported');
  }, [showToast]);

  const handleExportCSV = useCallback(() => {
    const now = Date.now();
    if (now - exportCooldownRef.current < 350) return;
    exportCooldownRef.current = now;
    exportLedgerCSV(blocksRef.current);
    showToast('CSV custody log exported');
  }, [showToast]);

  const handleScanTrigger = useCallback(
    (verdict) => {
      clearScanTimers();
      const currentBlocks = blocksRef.current;
      if (!currentBlocks.length) {
        setScanState(null);
        return;
      }

      const limit = verdict.valid
        ? currentBlocks.length - 1
        : Math.min(verdict.brokenIndex ?? 0, currentBlocks.length - 1);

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
    [clearScanTimers, showToast]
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

  const openPalette = useCallback(() => {
    setIsSpecOpen(false);
    setHexInspection(null);
    setIsPaletteOpen(true);
  }, []);

  const openSpec = useCallback(() => {
    setIsPaletteOpen(false);
    setHexInspection(null);
    setIsSpecOpen(true);
  }, []);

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
          onOpenPalette={openPalette}
          onOpenSpec={openSpec}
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
                  onSealExhibit={handleSealExhibit}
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
                  onLogVerification={handleAppendVerification}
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
                  onLogTransfer={handleAppendTransfer}
                  onSimulateTamper={handleSimulateTamper}
                  onExportJSON={handleExportJSON}
                  onExportCSV={handleExportCSV}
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

        <CopyToast toasts={toasts} />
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
        onExportJSON={handleExportJSON}
        onExportCSV={handleExportCSV}
        onPrintCertificate={() => handlePrintCertificate(null)}
        onSimulateTamper={handleSimulateTamper}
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
