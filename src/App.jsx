import { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import IntakePanel from './components/IntakePanel.jsx';
import StampBadge from './components/StampBadge.jsx';
import { loadLedger, resetDemoData } from './lib/store.js';

export default function App() {
  const [blocks, setBlocks] = useState([]);
  const [activeTab, setActiveTab] = useState('intake');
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

  return (
    <div className="dossier-shell">
      <Header
        blocks={blocks}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onResetDemo={handleResetDemo}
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
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">02 // Exhibit Verification</h2>
              <StampBadge variant="simulation">MODULE PENDING</StampBadge>
            </div>
            <div className="panel-body">
              <p className="muted" style={{ margin: 0 }}>
                Exhibit re-hash comparison and tamper-diff inspection will appear here.
              </p>
            </div>
          </section>
        )}

        {activeTab === 'ledger' && (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">03 // Full Custody Ledger</h2>
              <span className="mono muted" style={{ fontSize: '11px' }}>
                {blocks.length} BLOCK{blocks.length === 1 ? '' : 'S'} RECORDED
              </span>
            </div>
            <div className="panel-body">
              <p className="muted" style={{ margin: 0 }}>
                Full custody transfer, tamper-simulation, and JSON/CSV export tools will appear here.
              </p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
