import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Link2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { sha256String, verifyChain } from './lib/crypto.js';
import { loadLedger, resetDemoData } from './lib/store.js';

export default function App() {
  const [blocks, setBlocks] = useState([]);
  const [verification, setVerification] = useState(null);
  const [engineReady, setEngineReady] = useState(false);
  const [error, setError] = useState(null);

  const hydrateAndVerify = useCallback(async (loaderFn) => {
    try {
      setError(null);
      const probe = await sha256String('evidencechain-selftest');
      setEngineReady(typeof probe === 'string' && probe.length === 64);

      const loaded = await loaderFn();
      const result = await verifyChain(loaded);
      setBlocks(loaded);
      setVerification(result);
    } catch (err) {
      setEngineReady(false);
      setError(err instanceof Error ? err.message : 'Crypto initialization failed.');
    }
  }, []);

  useEffect(() => {
    hydrateAndVerify(loadLedger);
  }, [hydrateAndVerify]);

  const handleResetDemo = () => {
    hydrateAndVerify(resetDemoData);
  };

  const isIntact = Boolean(verification?.valid);

  return (
    <div className="dossier-shell">
      <header className="dossier-header">
        <div>
          <div className="dossier-kicker">
            <Lock size={12} />
            <span>FOR01 // DECODEP HACKDAY 2.0 // DIGITAL EVIDENCE VAULT</span>
          </div>
          <h1 className="dossier-title">EvidenceChain</h1>
          <p className="dossier-subtitle">
            Client-side SHA-256 chain of custody ledger (synthetic forensic simulation)
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {verification && (
            <span
              className={`stamp ${isIntact ? 'stamp--intact' : 'stamp--tampered'}`}
            >
              {isIntact ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
              {isIntact ? 'INTACT / VERIFIED' : 'TAMPERED / MISMATCH'}
            </span>
          )}
          <button
            type="button"
            className="btn"
            onClick={handleResetDemo}
            title="Restore initial synthetic demo case"
          >
            <RotateCcw size={12} />
            Reset Demo
          </button>
        </div>
      </header>

      {error && (
        <section
          className="panel"
          style={{ marginBottom: '20px', borderColor: 'var(--verdict-tampered)' }}
        >
          <div className="panel-body">
            <span className="stamp stamp--tampered">
              <ShieldAlert size={13} />
              ENGINE ERROR
            </span>
            <p className="mono" style={{ marginTop: '10px', marginBottom: 0 }}>
              {error}
            </p>
          </div>
        </section>
      )}

      <section className="panel" style={{ marginBottom: '20px' }}>
        <div className="panel-header">
          <h2 className="panel-title">Crypto Engine &amp; Ledger Diagnostics</h2>
          <span className="mono muted" style={{ fontSize: '11px' }}>
            KEY: evidencechain_v1_ledger
          </span>
        </div>
        <div className="panel-body">
          <div className="meta-grid">
            <div className="meta-cell">
              <div className="meta-label">Web Crypto Engine</div>
              <div className="meta-value">
                {engineReady ? 'SHA-256 ACTIVE' : 'INITIALIZING'}
              </div>
            </div>
            <div className="meta-cell">
              <div className="meta-label">Chain Verification</div>
              <div className="meta-value">
                {verification
                  ? `${verification.valid ? 'PASS' : 'FAIL'} (${verification.checkedCount} / ${blocks.length} blocks)`
                  : 'CHECKING...'}
              </div>
            </div>
            <div className="meta-cell">
              <div className="meta-label">Seeded Case / Exhibit</div>
              <div className="meta-value">
                {blocks[0] ? `${blocks[0].caseId} / ${blocks[0].exhibitId}` : '—'}
              </div>
            </div>
            <div className="meta-cell">
              <div className="meta-label">Head Block Hash</div>
              <div className="meta-value">
                {blocks.length > 0
                  ? `${blocks[blocks.length - 1].blockHash.slice(0, 16)}...`
                  : '—'}
              </div>
            </div>
          </div>

          {verification && !verification.valid && verification.reason && (
            <p
              className="mono"
              style={{
                marginTop: '12px',
                marginBottom: 0,
                color: 'var(--verdict-tampered)',
                fontSize: '12px',
              }}
            >
              Broken at Block #{verification.brokenIndex}: {verification.reason}
            </p>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Custody Ledger Preview</h2>
          <span className="mono muted" style={{ fontSize: '11px' }}>
            {blocks.length} RECORD{blocks.length === 1 ? '' : 'S'}
          </span>
        </div>
        <div className="panel-body" style={{ display: 'grid', gap: '12px' }}>
          {blocks.map((block) => {
            const isGenesis = block.eventType === 'GENESIS_SEAL';
            return (
              <article
                key={block.blockHash}
                style={{
                  border: '1px solid var(--border-hairline)',
                  backgroundColor: 'var(--bg-canvas)',
                  padding: '14px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    marginBottom: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      BLOCK #{String(block.index).padStart(2, '0')}
                    </span>
                    <span
                      className={`stamp ${
                        isGenesis ? 'stamp--verified' : 'stamp--transfer'
                      }`}
                    >
                      {block.eventType}
                    </span>
                  </div>
                  <span className="mono muted" style={{ fontSize: '11px' }}>
                    {block.timestamp}
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gap: '6px',
                    fontSize: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileText size={13} className="muted" />
                    <span className="mono">{block.fileName}</span>
                    <span className="mono muted">({block.fileSize} bytes)</span>
                    <span className="muted">—</span>
                    <span>{block.actor}</span>
                  </div>
                  <div className="hash-line">
                    <span className="muted">FILE SHA-256: </span>
                    {block.fileHash}
                  </div>
                  <div className="hash-line">
                    <span className="muted">
                      <Link2
                        size={11}
                        style={{ display: 'inline', verticalAlign: '-1px', marginRight: '4px' }}
                      />
                      PREV HASH:{' '}
                    </span>
                    {block.prevHash}
                  </div>
                  <div className="hash-line">
                    <span className="muted">BLOCK HASH: </span>
                    {block.blockHash}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
