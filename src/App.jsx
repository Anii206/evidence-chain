import { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import IntakePanel from './components/IntakePanel.jsx';
import LedgerPanel from './components/LedgerPanel.jsx';
import StampBadge from './components/StampBadge.jsx';
import VerifyPanel from './components/VerifyPanel.jsx';
import { loadLedger, resetDemoData } from './lib/store.js';

export default function App() {
  const [blocks, setBlocks] = useState([]);
  const [activeTab, setActiveTab] = useState('intake');
  const [ledgerVerdict, setLedgerVerdict] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const hydrateLedger = useCallback(async (loaderFn) => {
    try {
      setLoadError(null);
      const data = await loaderFn();
      setBlocks(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to initialize ledger.'
      );
    }
  }, []);

  useEffect(() => {
    hydrateLedger(loadLedger);
  }, [hydrateLedger]);

  const handleResetDemo = () => {
    hydrateLedger(resetDemoData);
  };

  const brokenIndex =
    ledgerVerdict && !ledgerVerdict.valid ? ledgerVerdict.brokenIndex : null;

  return (
    <div className="dossier-shell">
      <Header
        blocks={blocks}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onResetDemo={handleResetDemo}
        onVerdictChange={setLedgerVerdict}
      />

      {loadError && (
        <section
          className="panel"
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
        {activeTab === 'intake' && (
          <IntakePanel blocks={blocks} onBlockSealed={setBlocks} />
        )}

        {activeTab === 'verify' && (
          <VerifyPanel blocks={blocks} onBlockLogged={setBlocks} />
        )}

        {activeTab === 'ledger' && (
          <LedgerPanel
            blocks={blocks}
            onBlocksChange={setBlocks}
            onResetDemo={handleResetDemo}
            brokenIndex={brokenIndex}
          />
        )}
      </main>
    </div>
  );
}
