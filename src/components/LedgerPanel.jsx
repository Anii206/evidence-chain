import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Link2,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { GENESIS_PREV_HASH, computeBlockHash } from '../lib/crypto.js';
import { getRoleConfig } from '../lib/roles.js';
import {
  exportLedgerCSV,
  exportLedgerJSON,
  saveLedger,
} from '../lib/store.js';
import MerkleTreeCard from './MerkleTreeCard.jsx';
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

function getShortEventLabel(eventType) {
  switch (eventType) {
    case 'GENESIS_SEAL':
      return 'SEAL';
    case 'CUSTODY_TRANSFER':
      return 'TRANSFER';
    case 'VERIFICATION_PASS':
      return 'VERIFY';
    case 'VERIFICATION_FAIL':
      return 'VERIFY FAIL';
    default:
      return eventType || 'EVENT';
  }
}

function truncateHash(hash) {
  if (typeof hash !== 'string' || hash.length < 16) return hash || '—';
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

export default function LedgerPanel({
  blocks = [],
  roleId = 'field_officer',
  onBlocksChange,
  onResetDemo,
  brokenIndex = null,
  scanState = null,
  jumpBlockRequest = null,
  onPrintCertificate,
  onNotify,
}) {
  const blockRefs = useRef({});
  const focusTimerRef = useRef(null);
  const roleConfig = getRoleConfig(roleId);

  const [searchQuery, setSearchQuery] = useState('');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [copiedKey, setCopiedKey] = useState(null);
  const [focusedIndex, setFocusedIndex] = useState(null);

  const [showTransferForm, setShowTransferForm] = useState(false);
  const [selectedExhibitKey, setSelectedExhibitKey] = useState('');
  const [fromCustodian, setFromCustodian] = useState('');
  const [toCustodian, setToCustodian] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferError, setTransferError] = useState(null);
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);

  const [tamperNotice, setTamperNotice] = useState(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!roleConfig.canTransfer) {
      setShowTransferForm(false);
    }
  }, [roleConfig.canTransfer]);

  useEffect(() => {
    if (!showTransferForm) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setShowTransferForm(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showTransferForm]);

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

  const handleJumpToBlock = (blockIndex) => {
    if (eventFilter !== 'ALL' || searchQuery) {
      setEventFilter('ALL');
      setSearchQuery('');
    }
    setFocusedIndex(blockIndex);
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      setFocusedIndex(null);
    }, 1500);

    requestAnimationFrame(() => {
      const target = blockRefs.current[blockIndex];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  useEffect(() => {
    if (jumpBlockRequest && typeof jumpBlockRequest.index === 'number') {
      handleJumpToBlock(jumpBlockRequest.index);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpBlockRequest]);

  const handleCopy = async (key, label, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (onNotify) {
        onNotify(`${label} copied to clipboard`);
      }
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
      if (onNotify) {
        onNotify(`Custody transfer logged at Block #${payload.index}`);
      }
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
      `Injected unauthorized field edit into Block #${targetIdx} without recomputing blockHash. Click "Verify Full Ledger" in the header (or press V) to detect the break.`
    );
    if (onNotify) {
      onNotify(`Tamper injected at Block #${targetIdx} (hash unchanged)`);
    }
  };

  const handleReset = () => {
    setTamperNotice(null);
    setShowTransferForm(false);
    if (onResetDemo) {
      onResetDemo();
    }
  };

  const handleExportJSON = () => {
    exportLedgerJSON(blocks);
    if (onNotify) onNotify('JSON manifest exported');
  };

  const handleExportCSV = () => {
    exportLedgerCSV(blocks);
    if (onNotify) onNotify('CSV custody log exported');
  };

  return (
    <div className="ledger-layout">
      <div>
        <div className="section-kicker">SEC-03 // IMMUTABLE LOG</div>

        {!roleConfig.canTransfer && (
          <div className="role-restricted-banner" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <StampBadge variant="transfer" animateSlam={false}>
                ROLE RESTRICTED
              </StampBadge>
              <span>
                <strong>{roleConfig.label}</strong> is in read-only forensic
                audit mode. Custody transfers and tamper simulations are disabled.
              </span>
            </div>
          </div>
        )}

        <div style={{ marginBottom: '18px' }}>
          <MerkleTreeCard blocks={blocks} onNotify={onNotify} />
        </div>

        {/* Toolbar: Filters, Custody Transfer drawer trigger, Exports, Print */}
        <section className="panel reg-card">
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
                <div style={{ position: 'relative', flex: '1 1 200px' }}>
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
                  style={{ width: 'auto', minWidth: '180px' }}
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
                <motion.button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => setShowTransferForm((prev) => !prev)}
                  disabled={exhibits.length === 0 || !roleConfig.canTransfer}
                  title={
                    roleConfig.canTransfer
                      ? 'Append a hash-chained custody transfer block'
                      : 'Restricted in COURT AUDITOR read-only mode'
                  }
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                >
                  {showTransferForm ? <X size={13} /> : <Plus size={13} />}
                  <span>
                    {!roleConfig.canTransfer
                      ? 'Transfer Restricted'
                      : showTransferForm
                        ? 'Close Transfer'
                        : 'Log Custody Transfer'}
                  </span>
                </motion.button>

                <button
                  type="button"
                  className="btn"
                  onClick={handleExportJSON}
                  disabled={blocks.length === 0}
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Export JSON Manifest</span>
                </button>

                <button
                  type="button"
                  className="btn"
                  onClick={handleExportCSV}
                  disabled={blocks.length === 0}
                >
                  <FileSpreadsheet size={13} aria-hidden="true" />
                  <span>Export CSV Log</span>
                </button>

                {onPrintCertificate && (
                  <button
                    type="button"
                    className="btn"
                    onClick={onPrintCertificate}
                    disabled={blocks.length === 0}
                  >
                    <Printer size={13} aria-hidden="true" />
                    <span>Print / Save PDF Certificate</span>
                  </button>
                )}
              </div>
            </div>

            {/* Smooth spring drawer for Log Custody Transfer */}
            <AnimatePresence initial={false}>
              {showTransferForm && (
                <motion.form
                  key="transfer-drawer"
                  onSubmit={handleTransferSubmit}
                  noValidate
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{
                    type: 'spring',
                    stiffness: 400,
                    damping: 32,
                  }}
                  style={{ overflow: 'hidden' }}
                >
                  <div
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
                          onChange={(e) =>
                            handleSelectTransferExhibit(e.target.value)
                          }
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

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: '8px',
                      }}
                    >
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setShowTransferForm(false)}
                      >
                        Cancel
                      </button>
                      <motion.button
                        type="submit"
                        className="btn btn-primary"
                        disabled={isSubmittingTransfer}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.97 }}
                      >
                        {isSubmittingTransfer
                          ? 'Appending Block...'
                          : 'Append Custody Transfer'}
                      </motion.button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>

      {/* Interactive Cryptographic Chain Map Strip */}
      {blocks.length > 0 && (
        <section className="panel reg-card">
          <div className="panel-header">
            <h2 className="panel-title">03B // Cryptographic Chain Map</h2>
            <span className="mono muted" style={{ fontSize: '11px' }}>
              CLICK NODE TO JUMP TO BLOCK
            </span>
          </div>
          <div className="panel-body" style={{ paddingTop: '12px', paddingBottom: '10px' }}>
            <div className="chain-map-scroll">
              <div className="chain-map-strip" role="list" aria-label="Chain of custody node map">
                {blocks.map((block, idx) => {
                  const isBroken = brokenIndex === block.index;
                  const isScanned =
                    scanState && block.index <= scanState.activeIndex;
                  const isScanFail =
                    isScanned &&
                    !scanState.valid &&
                    block.index === scanState.brokenIndex;
                  const isScanPass = isScanned && !isScanFail;

                  const nodeStatusClass =
                    isBroken || isScanFail
                      ? 'chain-map-node--fail'
                      : isScanPass
                        ? 'chain-map-node--pass'
                        : '';

                  const nextBlock = blocks[idx + 1];
                  const nextScanned =
                    nextBlock &&
                    scanState &&
                    nextBlock.index <= scanState.activeIndex;
                  const nextFail =
                    nextBlock &&
                    nextScanned &&
                    !scanState.valid &&
                    nextBlock.index === scanState.brokenIndex;

                  return (
                    <div
                      key={`map-${block.index}-${block.blockHash}`}
                      role="listitem"
                      style={{ display: 'inline-flex', alignItems: 'center' }}
                    >
                      <motion.button
                        type="button"
                        className={`chain-map-node ${nodeStatusClass}`.trim()}
                        onClick={() => handleJumpToBlock(block.index)}
                        whileTap={{ scale: 0.96 }}
                        animate={
                          isScanFail
                            ? {
                                boxShadow: [
                                  '0 0 0 0 rgba(239,68,68,0)',
                                  '0 0 12px 0 rgba(239,68,68,0.55)',
                                  '0 0 0 0 rgba(239,68,68,0)',
                                ],
                              }
                            : undefined
                        }
                        transition={{ duration: 0.3 }}
                      >
                        <span style={{ color: 'var(--text-muted)' }}>
                          #{block.index}
                        </span>
                        <span>{getShortEventLabel(block.eventType)}</span>
                      </motion.button>

                      {idx < blocks.length - 1 && (
                        <div className="chain-map-link" aria-hidden="true">
                          {(isScanPass || nextScanned) && (
                            <motion.div
                              className="chain-map-link-fill"
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: 0.16, ease: 'easeOut' }}
                              style={{
                                backgroundColor: nextFail
                                  ? 'var(--verdict-tampered)'
                                  : 'var(--verdict-verified)',
                              }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Vertical Chronological Forensic Timeline */}
      <section className="panel reg-card">
        <div className="panel-header">
          <h2 className="panel-title">03C // Chronological Custody Chain</h2>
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
              <AnimatePresence initial={false}>
                {filteredBlocks.map((block, listIdx) => {
                  const isBroken = brokenIndex === block.index;
                  const isFocused = focusedIndex === block.index;
                  const isScanned =
                    scanState && block.index <= scanState.activeIndex;
                  const isScanFail =
                    isScanned &&
                    !scanState.valid &&
                    block.index === scanState.brokenIndex;
                  const isScanPass = isScanned && !isScanFail;

                  const prevKey = `prev-${block.index}`;
                  const currKey = `curr-${block.index}`;
                  const isLast = listIdx === filteredBlocks.length - 1;
                  const staggerDelay = Math.min(listIdx * 0.03, 0.2);

                  const itemStateClass =
                    isBroken || isScanFail
                      ? 'timeline-item--scan-fail'
                      : isScanPass
                        ? 'timeline-item--scan-pass'
                        : isFocused
                          ? 'timeline-item--focused'
                          : '';

                  const nodeStateClass =
                    isBroken || isScanFail
                      ? 'timeline-node--broken'
                      : isScanPass
                        ? 'timeline-node--pass'
                        : '';

                  return (
                    <motion.article
                      layout
                      key={`${block.index}-${block.blockHash}`}
                      ref={(el) => {
                        blockRefs.current[block.index] = el;
                      }}
                      className={`timeline-item ${itemStateClass}`.trim()}
                      initial={{ opacity: 0, y: 10 }}
                      animate={
                        isScanFail
                          ? {
                              opacity: 1,
                              y: 0,
                              boxShadow: [
                                '0 0 0 0 rgba(239, 68, 68, 0)',
                                '0 0 18px 0 rgba(239, 68, 68, 0.35)',
                                'inset 0 0 0 1px rgba(239, 68, 68, 0.3)',
                              ],
                            }
                          : { opacity: 1, y: 0 }
                      }
                      exit={{ opacity: 0, y: -6 }}
                      transition={{
                        layout: { type: 'spring', stiffness: 420, damping: 34 },
                        duration: 0.18,
                        delay: staggerDelay,
                        ease: 'easeOut',
                      }}
                    >
                    {!isLast && (
                      <motion.svg
                        className="timeline-rail-svg"
                        viewBox="0 0 16 100"
                        preserveAspectRatio="none"
                        initial={{ opacity: 0, scaleY: 0 }}
                        animate={{ opacity: 1, scaleY: 1 }}
                        transition={{
                          duration: 0.22,
                          delay: staggerDelay,
                          ease: 'easeOut',
                        }}
                        style={{ transformOrigin: 'top center' }}
                        aria-hidden="true"
                      >
                        <line
                          x1="8"
                          y1="0"
                          x2="8"
                          y2="100"
                          stroke={
                            isScanFail || isBroken
                              ? 'var(--verdict-tampered)'
                              : isScanPass
                                ? 'var(--verdict-verified)'
                                : 'var(--border-subtle)'
                          }
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      </motion.svg>
                    )}

                    <span
                      className={`timeline-node ${nodeStateClass}`.trim()}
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
                          animateSlam={false}
                        >
                          {block.eventType}
                        </StampBadge>
                        <span
                          className="mono"
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {block.caseId} / {block.exhibitId}
                        </span>
                        {(isBroken || isScanFail) && (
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
                        <span
                          className="meta-label"
                          style={{ marginRight: '8px' }}
                        >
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
                        <ArrowRight
                          size={12}
                          className="muted"
                          aria-hidden="true"
                        />
                        <span className="muted">block:</span>
                        <span
                          style={{
                            color:
                              isBroken || isScanFail
                                ? 'var(--verdict-tampered)'
                                : isScanPass
                                  ? 'var(--verdict-verified)'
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
                          onClick={() =>
                            handleCopy(
                              prevKey,
                              `Block #${block.index} prevHash`,
                              block.prevHash
                            )
                          }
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
                          onClick={() =>
                            handleCopy(
                              currKey,
                              `Block #${block.index} blockHash`,
                              block.blockHash
                            )
                          }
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
                  </motion.article>
                  );
                })}
              </AnimatePresence>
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
            <StampBadge variant="simulation" animateSlam={false}>
              DEMO ONLY
            </StampBadge>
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
            <p
              className="muted"
              style={{ margin: 0, fontSize: '12px', maxWidth: '620px' }}
            >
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
              <strong>Verify Full Ledger</strong> in the header (or press{' '}
              <span className="mono">V</span>) to watch the sequential integrity
              scan halt on the broken block.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <motion.button
                type="button"
                className="btn btn-danger"
                onClick={handleSimulateTamper}
                disabled={blocks.length === 0 || !roleConfig.canSimulateTamper}
                title={
                  roleConfig.canSimulateTamper
                    ? 'Alter Block #0 without updating blockHash'
                    : 'Restricted in COURT AUDITOR read-only mode'
                }
                whileTap={{ scale: 0.97 }}
              >
                <ShieldAlert size={13} aria-hidden="true" />
                <span>
                  {roleConfig.canSimulateTamper
                    ? 'Simulate Tamper'
                    : 'Tamper Restricted'}
                </span>
              </motion.button>

              <button type="button" className="btn" onClick={handleReset}>
                <RotateCcw size={13} aria-hidden="true" />
                <span>Reset Demo Data</span>
              </button>
            </div>
          </div>

          <AnimatePresence>
            {tamperNotice && (
              <motion.div
                role="status"
                className="mono"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                style={{
                  padding: '9px 12px',
                  border: '1px solid var(--verdict-tampered)',
                  color: 'var(--verdict-tampered)',
                  fontSize: '12px',
                }}
              >
                {tamperNotice}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>
    </div>
  );
}
