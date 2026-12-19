import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Link2,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { GENESIS_PREV_HASH, computeBlockHash } from '../lib/crypto.js';
import {
  exportLedgerCSV,
  exportLedgerJSON,
  saveLedger,
} from '../lib/store.js';
import StampBadge from './StampBadge.jsx';

const EVENT_TYPES = [
  'ALL',
  'GENESIS_SEAL',
  'CUSTODY_TRANSFER',
  'VERIFICATION_PASS',
  'VERIFICATION_FAIL',
];

function getEventBadgeVariant(eventType) {
  switch (eventType) {
    case 'GENESIS_SEAL':
      return 'sealed';
    case 'CUSTODY_TRANSFER':
      return 'transfer';
    case 'VERIFICATION_PASS':
      return 'verified';
    case 'VERIFICATION_FAIL':
      return 'tampered';
    default:
      return 'simulation';
  }
}

function truncateHash(hash) {
  if (typeof hash !== 'string' || hash.length < 16) return hash || '—';
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

export default function LedgerPanel({
  blocks = [],
  onBlocksChange,
  onResetDemo,
  brokenIndex = null,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [copiedKey, setCopiedKey] = useState(null);

  // Custody transfer inline form state
  const [showTransferForm, setShowTransferForm] = useState(false);
  const [selectedExhibitKey, setSelectedExhibitKey] = useState('');
  const [fromCustodian, setFromCustodian] = useState('');
  const [toCustodian, setToCustodian] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferError, setTransferError] = useState(null);
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);

  // Simulation utility feedback
  const [tamperNotice, setTamperNotice] = useState(null);

  // Unique exhibits with their latest known custodian
  const exhibits = useMemo(() => {
    const map = new Map();
    for (const block of blocks) {
      const key = `${block.caseId || ''}::${block.exhibitId || ''}`;
      const existing = map.get(key);
      map.set(key, {
        key,
        caseId: block.caseId,
        exhibitId: block.exhibitId,
        fileName: existing?.fileName || block.fileName,
        fileSize: existing?.fileSize ?? block.fileSize,
        fileHash: existing?.fileHash || block.fileHash,
        latestCustodian:
          block.toCustodian || block.custodian || block.actor || '',
      });
    }
    return Array.from(map.values());
  }, [blocks]);

  useEffect(() => {
    if (exhibits.length === 0) {
      setSelectedExhibitKey('');
      return;
    }
    const found = exhibits.find((ex) => ex.key === selectedExhibitKey);
    if (!found) {
      setSelectedExhibitKey(exhibits[0].key);
      setFromCustodian(exhibits[0].latestCustodian);
    }
  }, [exhibits, selectedExhibitKey]);

  const handleSelectTransferExhibit = (key) => {
    setSelectedExhibitKey(key);
    const ex = exhibits.find((item) => item.key === key);
    if (ex) {
      setFromCustodian(ex.latestCustodian);
    }
  };

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return blocks.filter((block) => {
      if (eventFilter !== 'ALL' && block.eventType !== eventFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        block.caseId,
        block.exhibitId,
        block.fileName,
        block.actor,
        block.custodian,
        block.fromCustodian,
        block.toCustodian,
        block.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [blocks, eventFilter, searchQuery]);

  const handleCopy = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    setTransferError(null);

    const exhibit = exhibits.find((ex) => ex.key === selectedExhibitKey);
    if (!exhibit) {
      setTransferError('Select a sealed exhibit to transfer.');
      return;
    }
    if (!fromCustodian.trim()) {
      setTransferError('From custodian is required.');
      return;
    }
    if (!toCustodian.trim()) {
      setTransferError('To custodian is required.');
      return;
    }

    setIsSubmittingTransfer(true);
    try {
      const prevHash =
        blocks.length > 0
          ? blocks[blocks.length - 1].blockHash
          : GENESIS_PREV_HASH;

      const payload = {
        index: blocks.length,
        timestamp: new Date().toISOString(),
        eventType: 'CUSTODY_TRANSFER',
        caseId: exhibit.caseId,
        exhibitId: exhibit.exhibitId,
        fileName: exhibit.fileName,
        fileSize: exhibit.fileSize,
        fileHash: exhibit.fileHash,
        fromCustodian: fromCustodian.trim(),
        toCustodian: toCustodian.trim(),
        actor: toCustodian.trim(),
        custodian: toCustodian.trim(),
        notes:
          transferNotes.trim() ||
          `Custody transferred from ${fromCustodian.trim()} to ${toCustodian.trim()}.`,
        prevHash,
      };

      const blockHash = await computeBlockHash(payload);
      const nextBlocks = [...blocks, { ...payload, blockHash }];

      saveLedger(nextBlocks);
      if (onBlocksChange) {
        onBlocksChange(nextBlocks);
      }

      setFromCustodian(toCustodian.trim());
      setToCustodian('');
      setTransferNotes('');
      setShowTransferForm(false);
      setTamperNotice(null);
    } catch (err) {
      setTransferError(
        err instanceof Error ? err.message : 'Failed to append transfer block.'
      );
    } finally {
      setIsSubmittingTransfer(false);
    }
  };

  const handleSimulateTamper = () => {
    if (blocks.length === 0) return;
    // Mutate Block #0 (or first block) without recomputing its blockHash
    const targetIdx = 0;
    const mutatedBlocks = blocks.map((block, idx) => {
      if (idx !== targetIdx) return block;
      const suffix = ' [TAMPERED: unauthorized timestamp/note alteration]';
      const nextNotes = String(block.notes || '').includes('[TAMPERED:')
        ? `${block.notes} (2)`
        : `${block.notes || ''}${suffix}`;
      return {
        ...block,
        notes: nextNotes,
      };
    });

    saveLedger(mutatedBlocks);
    if (onBlocksChange) {
      onBlocksChange(mutatedBlocks);
    }
    setTamperNotice(
      `Injected unauthorized field edit into Block #${targetIdx} without recomputing blockHash. Click "Verify Full Ledger" in the header to detect the break.`
    );
  };

  const handleReset = () => {
    setTamperNotice(null);
    setShowTransferForm(false);
    if (onResetDemo) {
      onResetDemo();
    }
  };

  return (
    <div className="ledger-layout">
      {/* Toolbar: Filters, Custody Transfer trigger, Exports */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">03A // Custody Ledger Controls</h2>
          <span className="mono muted" style={{ fontSize: '11px' }}>
            SHOWING {filteredBlocks.length} OF {blocks.length} BLOCK
            {blocks.length === 1 ? '' : 'S'}
          </span>
        </div>

        <div className="panel-body">
          <div className="ledger-toolbar">
            <div className="ledger-filters">
              <div style={{ position: 'relative', flex: '1 1 220px' }}>
                <Search
                  size={13}
                  className="muted"
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="text"
                  className="field-input"
                  style={{ paddingLeft: '30px' }}
                  placeholder="Filter by Case ID, Exhibit ID, Custodian..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Filter ledger by Case ID or Exhibit ID"
                />
              </div>

              <select
                className="field-select"
                style={{ width: 'auto', minWidth: '190px' }}
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                aria-label="Filter by event type"
              >
                {EVENT_TYPES.map((evt) => (
                  <option key={evt} value={evt}>
                    EVENT: {evt}
                  </option>
                ))}
              </select>
            </div>

            <div className="ledger-actions">
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => setShowTransferForm((prev) => !prev)}
                disabled={exhibits.length === 0}
              >
                {showTransferForm ? <X size={13} /> : <Plus size={13} />}
                <span>
                  {showTransferForm ? 'Close Transfer' : 'Log Custody Transfer'}
                </span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => exportLedgerJSON(blocks)}
                disabled={blocks.length === 0}
              >
                <Download size={13} aria-hidden="true" />
                <span>Export JSON Manifest</span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => exportLedgerCSV(blocks)}
                disabled={blocks.length === 0}
              >
                <FileSpreadsheet size={13} aria-hidden="true" />
                <span>Export CSV Log</span>
              </button>
            </div>
          </div>

          {/* Inline Log Custody Transfer Panel */}
          {showTransferForm && (
            <form
              onSubmit={handleTransferSubmit}
              noValidate
              style={{
                marginTop: '16px',
                paddingTop: '16px',
                borderTop: '1px solid var(--border-hairline)',
                display: 'grid',
                gap: '12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <StampBadge variant="transfer">
                  NEW CUSTODY_TRANSFER BLOCK
                </StampBadge>
                <span className="mono muted" style={{ fontSize: '11px' }}>
                  TARGET INDEX #{String(blocks.length).padStart(2, '0')}
                </span>
              </div>

              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="transfer-exhibit" className="field-label">
                    Exhibit *
                  </label>
                  <select
                    id="transfer-exhibit"
                    className="field-select"
                    value={selectedExhibitKey}
                    onChange={(e) => handleSelectTransferExhibit(e.target.value)}
                  >
                    {exhibits.map((ex) => (
                      <option key={ex.key} value={ex.key}>
                        {ex.exhibitId} — {ex.caseId} ({ex.fileName})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="transfer-from" className="field-label">
                    From Custodian *
                  </label>
                  <input
                    id="transfer-from"
                    type="text"
                    className="field-input"
                    placeholder="Current custodian or vault location"
                    value={fromCustodian}
                    onChange={(e) => setFromCustodian(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="transfer-to" className="field-label">
                    To Custodian *
                  </label>
                  <input
                    id="transfer-to"
                    type="text"
                    className="field-input"
                    placeholder="Senior Analyst P. Nair — Lab Bay 02"
                    value={toCustodian}
                    onChange={(e) => setToCustodian(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="transfer-notes" className="field-label">
                    Transfer Reason / Location
                  </label>
                  <input
                    id="transfer-notes"
                    type="text"
                    className="field-input"
                    placeholder="Transferred for forensic timeline extraction"
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                  />
                </div>
              </div>

              {transferError && (
                <div
                  role="alert"
                  className="mono"
                  style={{
                    padding: '8px 10px',
                    border: '1px solid var(--verdict-tampered)',
                    color: 'var(--verdict-tampered)',
                    fontSize: '12px',
                  }}
                >
                  {transferError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowTransferForm(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmittingTransfer}
                >
                  {isSubmittingTransfer
                    ? 'Appending Block...'
                    : 'Append Custody Transfer'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Vertical Chronological Forensic Timeline */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">03B // Chronological Custody Chain</h2>
          <span className="mono muted" style={{ fontSize: '11px' }}>
            GENESIS → HEAD
          </span>
        </div>

        <div className="panel-body">
          {filteredBlocks.length === 0 ? (
            <p className="mono muted" style={{ margin: 0, fontSize: '12px' }}>
              No custody blocks match the active filter criteria.
            </p>
          ) : (
            <div className="timeline">
              {filteredBlocks.map((block) => {
                const isBroken = brokenIndex === block.index;
                const prevKey = `prev-${block.index}`;
                const currKey = `curr-${block.index}`;

                return (
                  <article
                    key={`${block.index}-${block.blockHash}`}
                    className={`timeline-item ${
                      isBroken ? 'timeline-item--broken' : ''
                    }`}
                  >
                    <span
                      className={`timeline-node ${
                        isBroken ? 'timeline-node--broken' : ''
                      }`}
                      aria-hidden="true"
                    />

                    <div className="timeline-head">
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '10px',
                        }}
                      >
                        <span className="mono" style={{ fontWeight: 700 }}>
                          #{block.index}
                        </span>
                        <StampBadge
                          variant={getEventBadgeVariant(block.eventType)}
                        >
                          {block.eventType}
                        </StampBadge>
                        <span
                          className="mono"
                          style={{ fontSize: '12px', color: 'var(--text-secondary)' }}
                        >
                          {block.caseId} / {block.exhibitId}
                        </span>
                        {isBroken && (
                          <StampBadge variant="tampered">
                            BROKEN LINK DETECTED
                          </StampBadge>
                        )}
                      </div>

                      <span className="mono muted" style={{ fontSize: '11px' }}>
                        {block.timestamp}
                      </span>
                    </div>

                    <div className="timeline-meta">
                      <div>
                        <div className="meta-label">Artifact</div>
                        <div className="mono" style={{ fontSize: '12px' }}>
                          {block.fileName}{' '}
                          <span className="muted">
                            ({block.fileSize?.toLocaleString()} B)
                          </span>
                        </div>
                      </div>

                      <div>
                        <div className="meta-label">Custodian Details</div>
                        <div style={{ fontSize: '12px' }}>
                          {block.fromCustodian && block.toCustodian ? (
                            <span>
                              <span className="muted">From:</span>{' '}
                              {block.fromCustodian}{' '}
                              <ArrowRight
                                size={11}
                                style={{
                                  display: 'inline',
                                  verticalAlign: '-1px',
                                }}
                              />{' '}
                              <span className="muted">To:</span>{' '}
                              {block.toCustodian}
                            </span>
                          ) : (
                            <span>
                              {block.actor}
                              {block.custodian &&
                              block.custodian !== block.actor
                                ? ` — ${block.custodian}`
                                : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {block.notes && (
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'var(--text-secondary)',
                          marginBottom: '10px',
                        }}
                      >
                        <span className="meta-label" style={{ marginRight: '8px' }}>
                          Notes:
                        </span>
                        <span>{block.notes}</span>
                      </div>
                    )}

                    <div className="hash-link-bar">
                      <div className="hash-link-pair">
                        <Link2 size={12} className="muted" aria-hidden="true" />
                        <span className="muted">prev:</span>
                        <span>{truncateHash(block.prevHash)}</span>
                        <ArrowRight size={12} className="muted" aria-hidden="true" />
                        <span className="muted">block:</span>
                        <span
                          style={{
                            color: isBroken
                              ? 'var(--verdict-tampered)'
                              : 'var(--text-primary)',
                          }}
                        >
                          {truncateHash(block.blockHash)}
                        </span>
                      </div>

                      <div className="hash-copy-group">
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '4px 8px', fontSize: '10px' }}
                          onClick={() => handleCopy(prevKey, block.prevHash)}
                          title="Copy full 64-char prevHash"
                        >
                          {copiedKey === prevKey ? (
                            <>
                              <Check size={11} />
                              <span>prevHash</span>
                            </>
                          ) : (
                            <>
                              <Copy size={11} />
                              <span>Copy prevHash</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '4px 8px', fontSize: '10px' }}
                          onClick={() => handleCopy(currKey, block.blockHash)}
                          title="Copy full 64-char blockHash"
                        >
                          {copiedKey === currKey ? (
                            <>
                              <Check size={11} />
                              <span>blockHash</span>
                            </>
                          ) : (
                            <>
                              <Copy size={11} />
                              <span>Copy blockHash</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Demo Controls (Simulation Utilities) */}
      <section className="demo-controls-panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 className="panel-title">
              Simulation Utilities // Demo Controls
            </h2>
            <StampBadge variant="simulation">DEMO ONLY</StampBadge>
          </div>
          <span className="mono muted" style={{ fontSize: '11px' }}>
            FORENSIC TAMPER &amp; RESET TOOLS
          </span>
        </div>

        <div className="panel-body" style={{ display: 'grid', gap: '12px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <p className="muted" style={{ margin: 0, fontSize: '12px', maxWidth: '620px' }}>
              <FlaskConical
                size={12}
                style={{
                  display: 'inline',
                  verticalAlign: '-2px',
                  marginRight: '6px',
                }}
              />
              Use <strong>Simulate Tamper</strong> to alter a stored block payload
              without recomputing its SHA-256 block hash, then click{' '}
              <strong>Verify Full Ledger</strong> in the header to demonstrate
              real-time tamper detection.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleSimulateTamper}
                disabled={blocks.length === 0}
              >
                <ShieldAlert size={13} aria-hidden="true" />
                <span>Simulate Tamper</span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={handleReset}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Reset Demo Data</span>
              </button>
            </div>
          </div>

          {tamperNotice && (
            <div
              role="status"
              className="mono"
              style={{
                padding: '9px 12px',
                border: '1px solid var(--verdict-tampered)',
                color: 'var(--verdict-tampered)',
                fontSize: '12px',
              }}
            >
              {tamperNotice}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
