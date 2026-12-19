import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  FileCheck,
  FileWarning,
  Hash,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  GENESIS_PREV_HASH,
  computeBlockHash,
  sha256File,
} from '../lib/crypto.js';
import { saveLedger } from '../lib/store.js';
import StampBadge from './StampBadge.jsx';

function formatSizeDelta(candidateSize, expectedSize) {
  if (typeof candidateSize !== 'number' || typeof expectedSize !== 'number') {
    return '—';
  }
  const delta = candidateSize - expectedSize;
  if (delta === 0) return '0 bytes (exact size match)';
  return `${delta > 0 ? '+' : ''}${delta} bytes (${candidateSize.toLocaleString()} vs ${expectedSize.toLocaleString()} bytes)`;
}

export default function VerifyPanel({ blocks = [], onBlockLogged, onNotify }) {
  const fileInputRef = useRef(null);
  const sweepTimerRef = useRef(null);
  const shouldReduceMotion = useReducedMotion();

  const sealedExhibits = useMemo(() => {
    const map = new Map();
    for (const block of blocks) {
      const key = `${block.caseId || ''}::${block.exhibitId || ''}`;
      if (!map.has(key)) {
        map.set(key, { key, ...block });
      } else if (
        block.eventType === 'GENESIS_SEAL' &&
        map.get(key).eventType !== 'GENESIS_SEAL'
      ) {
        map.set(key, { key, ...block });
      }
    }
    return Array.from(map.values());
  }, [blocks]);

  const [selectedKey, setSelectedKey] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isHashing, setIsHashing] = useState(false);
  const [isSweeping, setIsSweeping] = useState(false);
  const [isLogging, setIsLogging] = useState(false);
  const [candidateMeta, setCandidateMeta] = useState(null);
  const [hashError, setHashError] = useState(null);
  const [auditorName, setAuditorName] = useState('');
  const [loggedReceipt, setLoggedReceipt] = useState(null);

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (sealedExhibits.length === 0) {
      setSelectedKey('');
      return;
    }
    const exists = sealedExhibits.some((ex) => ex.key === selectedKey);
    if (!exists) {
      setSelectedKey(sealedExhibits[0].key);
    }
  }, [sealedExhibits, selectedKey]);

  const selectedExhibit = useMemo(
    () => sealedExhibits.find((ex) => ex.key === selectedKey) || null,
    [sealedExhibits, selectedKey]
  );

  const triggerScanSweep = () => {
    if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
    if (shouldReduceMotion) {
      setIsSweeping(false);
      return;
    }
    setIsSweeping(true);
    sweepTimerRef.current = setTimeout(() => {
      setIsSweeping(false);
    }, 350);
  };

  const comparison = useMemo(() => {
    if (!selectedExhibit || !candidateMeta) return null;
    const expected = (selectedExhibit.fileHash || '').toLowerCase();
    const computed = (candidateMeta.hash || '').toLowerCase();
    const isMatch = expected.length === 64 && expected === computed;

    let mismatchCount = 0;
    const chars = computed.split('').map((ch, idx) => {
      const matches = expected[idx] === ch;
      if (!matches) mismatchCount += 1;
      return { ch, matches, idx };
    });

    return {
      isMatch,
      expected,
      computed,
      chars,
      mismatchCount,
      sizeDeltaBytes: candidateMeta.size - selectedExhibit.fileSize,
      sizeDeltaText: formatSizeDelta(
        candidateMeta.size,
        selectedExhibit.fileSize
      ),
    };
  }, [selectedExhibit, candidateMeta]);

  const processCandidateFile = async (file) => {
    if (!file) return;
    setHashError(null);
    setLoggedReceipt(null);
    setIsHashing(true);
    try {
      const digest = await sha256File(file);
      setCandidateMeta({
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        hash: digest,
        verifiedAt: Date.now(),
      });
      triggerScanSweep();
    } catch (err) {
      setCandidateMeta(null);
      setHashError(
        err instanceof Error ? err.message : 'Failed to hash candidate file.'
      );
    } finally {
      setIsHashing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      processCandidateFile(file);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      processCandidateFile(file);
    }
  };

  const handleLogVerification = async () => {
    if (!selectedExhibit || !candidateMeta || !comparison) return;
    setIsLogging(true);
    setHashError(null);
    try {
      const eventType = comparison.isMatch
        ? 'VERIFICATION_PASS'
        : 'VERIFICATION_FAIL';
      const actorLabel =
        auditorName.trim() || 'Independent Verification Terminal';
      const prevHash =
        blocks.length > 0
          ? blocks[blocks.length - 1].blockHash
          : GENESIS_PREV_HASH;

      const payload = {
        index: blocks.length,
        timestamp: new Date().toISOString(),
        eventType,
        caseId: selectedExhibit.caseId,
        exhibitId: selectedExhibit.exhibitId,
        fileName: candidateMeta.name,
        fileSize: candidateMeta.size,
        fileHash: candidateMeta.hash,
        expectedFileHash: selectedExhibit.fileHash,
        sizeDeltaBytes: comparison.sizeDeltaBytes,
        actor: actorLabel,
        custodian: actorLabel,
        notes: comparison.isMatch
          ? `Integrity check PASSED for ${selectedExhibit.exhibitId} (${candidateMeta.name}); SHA-256 matches sealed record.`
          : `Integrity check FAILED for ${selectedExhibit.exhibitId} (${candidateMeta.name}); ${comparison.mismatchCount}/64 hex chars mismatched (${comparison.sizeDeltaText}).`,
        prevHash,
      };

      const blockHash = await computeBlockHash(payload);
      const newBlock = { ...payload, blockHash };
      const nextBlocks = [...blocks, newBlock];

      saveLedger(nextBlocks);
      if (onBlockLogged) {
        onBlockLogged(nextBlocks);
      }
      setLoggedReceipt(newBlock);
      if (onNotify) {
        onNotify(`${eventType} recorded at Block #${newBlock.index}`);
      }
    } catch (err) {
      setHashError(
        err instanceof Error
          ? err.message
          : 'Failed to record verification event.'
      );
    } finally {
      setIsLogging(false);
    }
  };

  return (
    <div className="verify-layout">
      <div>
        <div className="section-kicker">SEC-02 // HASH DIFF</div>

        <div className="verify-top-grid">
          {/* Left compact metadata rail: Target Sealed Exhibit Selector */}
          <section className="panel reg-card">
            <div className="panel-header">
              <h2 className="panel-title">02A // Target Sealed Exhibit</h2>
              <span className="mono muted" style={{ fontSize: '11px' }}>
                {sealedExhibits.length} SEALED
              </span>
            </div>

            <div className="panel-body" style={{ display: 'grid', gap: '14px' }}>
              <div className="field-group">
                <label htmlFor="verify-exhibit-select" className="field-label">
                  Select Sealed Exhibit
                </label>
                <select
                  id="verify-exhibit-select"
                  className="field-select"
                  value={selectedKey}
                  onChange={(e) => {
                    setSelectedKey(e.target.value);
                    setLoggedReceipt(null);
                    if (candidateMeta) triggerScanSweep();
                  }}
                  disabled={sealedExhibits.length === 0}
                >
                  {sealedExhibits.length === 0 ? (
                    <option value="">No sealed exhibits in ledger</option>
                  ) : (
                    sealedExhibits.map((ex) => (
                      <option key={ex.key} value={ex.key}>
                        {ex.exhibitId} — {ex.caseId} — {ex.fileName} (
                        {ex.fileHash.slice(0, 12)}...)
                      </option>
                    ))
                  )}
                </select>
              </div>

              {selectedExhibit && (
                <div style={{ display: 'grid', gap: '10px' }}>
                  <div className="meta-grid">
                    <div className="meta-cell">
                      <div className="meta-label">Case / Exhibit</div>
                      <div className="meta-value" style={{ fontSize: '12px' }}>
                        {selectedExhibit.caseId} / {selectedExhibit.exhibitId}
                      </div>
                    </div>
                    <div className="meta-cell">
                      <div className="meta-label">Sealed Size</div>
                      <div className="meta-value" style={{ fontSize: '12px' }}>
                        {selectedExhibit.fileSize?.toLocaleString()} bytes
                      </div>
                    </div>
                  </div>

                  <div className="meta-cell">
                    <div className="meta-label">Sealed Filename</div>
                    <div className="meta-value" style={{ fontSize: '12px' }}>
                      {selectedExhibit.fileName}
                    </div>
                  </div>

                  <div className="meta-cell">
                    <div className="meta-label">Sealed SHA-256 Digest</div>
                    <div className="hash-line">{selectedExhibit.fileHash}</div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Right focal column: Candidate File Dropzone */}
          <section className="panel reg-card">
            <div className="panel-header">
              <h2 className="panel-title">02B // Candidate Artifact Check</h2>
              {candidateMeta && (
                <span className="mono muted" style={{ fontSize: '11px' }}>
                  {candidateMeta.size.toLocaleString()} BYTES
                </span>
              )}
            </div>

            <div className="panel-body" style={{ display: 'grid', gap: '14px' }}>
              <motion.div
                className={`dropzone ${isDragging ? 'dropzone--active' : ''}`}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                animate={{
                  scale: isDragging ? 1.012 : 1,
                  borderColor: isDragging ? '#ffffff' : '#3a3a3a',
                }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="dropzone-input"
                  onChange={handleFileChange}
                  aria-label="Drop candidate file for integrity verification"
                />
                <motion.div
                  animate={{ y: isDragging ? -3 : 0 }}
                  transition={{ duration: 0.16 }}
                >
                  <Upload size={24} className="muted" aria-hidden="true" />
                </motion.div>
                <div className="dropzone-title">
                  {isHashing
                    ? 'COMPUTING CANDIDATE SHA-256...'
                    : isDragging
                      ? 'RELEASE TO RUN BITWISE COMPARISON'
                      : 'DROP CANDIDATE FILE TO VERIFY INTEGRITY'}
                </div>
                <div className="dropzone-sub">
                  Drop witness_statement_01.txt vs witness_statement_01_TAMPERED.txt to inspect the avalanche diff.
                </div>
              </motion.div>

              {hashError && (
                <div
                  role="alert"
                  className="mono"
                  style={{
                    padding: '9px 12px',
                    border: '1px solid var(--verdict-tampered)',
                    color: 'var(--verdict-tampered)',
                    fontSize: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <ShieldAlert size={14} />
                  <span>{hashError}</span>
                </div>
              )}

              <div className="field-group">
                <label htmlFor="verify-auditor" className="field-label">
                  Examiner / Auditor Name (Optional for Audit Log)
                </label>
                <input
                  id="verify-auditor"
                  type="text"
                  className="field-input"
                  placeholder="Independent Verification Terminal"
                  value={auditorName}
                  onChange={(e) => setAuditorName(e.target.value)}
                />
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Scan-line Sweep -> Verdict Reveal */}
      <AnimatePresence mode="wait">
        {isSweeping && candidateMeta && (
          <motion.section
            key="scan-sweep"
            className="scan-sweep-overlay reg-card"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <motion.div
              className="scan-sweep-line"
              initial={{ top: '0%' }}
              animate={{ top: '100%' }}
              transition={{ duration: 0.34, ease: 'linear' }}
            />
            <div className="mono" style={{ fontSize: '12px', letterSpacing: '0.1em' }}>
              SCANNING 256-BIT DIGEST AGAINST SEALED RECORD...
            </div>
          </motion.section>
        )}

        {!isSweeping && comparison && candidateMeta && selectedExhibit && (
          <motion.section
            key={`verdict-${candidateMeta.hash}-${selectedExhibit.key}-${comparison.isMatch}`}
            className={`verify-verdict-panel reg-card ${
              comparison.isMatch
                ? 'verify-verdict-panel--intact'
                : 'verify-verdict-panel--tampered'
            }`}
            aria-live="polite"
            initial={{ opacity: 0, y: 8 }}
            animate={
              comparison.isMatch
                ? {
                    opacity: 1,
                    y: 0,
                    boxShadow: [
                      '0 0 0 0 rgba(34, 197, 94, 0)',
                      '0 0 22px 0 rgba(34, 197, 94, 0.24)',
                      '0 0 0 1px rgba(34, 197, 94, 0.2)',
                    ],
                  }
                : {
                    opacity: 1,
                    y: 0,
                    x: [0, -6, 6, -4, 4, -2, 0],
                  }
            }
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >
            <div className="panel-header">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <StampBadge variant={comparison.isMatch ? 'verified' : 'tampered'}>
                  {comparison.isMatch
                    ? 'INTACT / VERIFIED'
                    : 'TAMPERED / MISMATCH'}
                </StampBadge>

                <span
                  className="mono"
                  style={{
                    fontSize: '12px',
                    fontWeight: 600,
                    color: comparison.isMatch
                      ? 'var(--verdict-verified)'
                      : 'var(--verdict-tampered)',
                  }}
                >
                  {comparison.isMatch ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FileCheck size={14} />
                      64 / 64 HEX CHARACTERS MATCH
                    </span>
                  ) : (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FileWarning size={14} />
                      {comparison.mismatchCount} / 64 HEX CHARACTERS MISMATCHED
                    </span>
                  )}
                </span>
              </div>

              <motion.button
                type="button"
                className={`btn ${comparison.isMatch ? 'btn-verify' : 'btn-primary'}`}
                onClick={handleLogVerification}
                disabled={isLogging}
                whileTap={{ scale: 0.97 }}
              >
                {comparison.isMatch ? (
                  <ShieldCheck size={13} aria-hidden="true" />
                ) : (
                  <ShieldAlert size={13} aria-hidden="true" />
                )}
                <span>
                  {isLogging
                    ? 'Recording Event...'
                    : 'Log Verification Event to Ledger'}
                </span>
              </motion.button>
            </div>

            <div className="panel-body" style={{ display: 'grid', gap: '14px' }}>
              <div className="meta-grid">
                <div className="meta-cell">
                  <div className="meta-label">Candidate File</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {candidateMeta.name}
                  </div>
                </div>
                <div className="meta-cell">
                  <div className="meta-label">File Size Delta</div>
                  <div
                    className="meta-value"
                    style={{
                      fontSize: '12px',
                      color:
                        comparison.sizeDeltaBytes === 0
                          ? comparison.isMatch
                            ? 'var(--verdict-verified)'
                            : 'var(--verdict-transfer)'
                          : 'var(--verdict-tampered)',
                    }}
                  >
                    {comparison.sizeDeltaText}
                  </div>
                </div>
                <div className="meta-cell">
                  <div className="meta-label">Audit Event Type</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {comparison.isMatch
                      ? 'VERIFICATION_PASS'
                      : 'VERIFICATION_FAIL'}
                  </div>
                </div>
              </div>

              <div className="hash-diff-grid">
                <div className="hash-diff-cell">
                  <div
                    className="meta-label"
                    style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Hash size={11} />
                    <span>Expected Hash (Sealed {selectedExhibit.exhibitId})</span>
                  </div>
                  <div
                    className="hash-diff-chars"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {comparison.expected}
                  </div>
                </div>

                <div className="hash-diff-cell">
                  <div
                    className="meta-label"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Hash size={11} />
                      <span>
                        Computed Hash (Candidate File — Mismatched Nibbles Highlighted)
                      </span>
                    </span>
                    <span
                      style={{
                        color: comparison.isMatch
                          ? 'var(--verdict-verified)'
                          : 'var(--verdict-tampered)',
                      }}
                    >
                      {comparison.mismatchCount} DIFF
                    </span>
                  </div>
                  <div
                    className="hash-diff-chars"
                    aria-label="Computed SHA-256 character diff"
                  >
                    {comparison.chars.map(({ ch, matches, idx }) =>
                      matches ? (
                        <span
                          key={idx}
                          className={
                            comparison.isMatch
                              ? 'hash-char-match--full'
                              : 'hash-char-match'
                          }
                        >
                          {ch}
                        </span>
                      ) : (
                        <motion.span
                          key={idx}
                          className="hash-char-mismatch"
                          initial={{ opacity: 0.15 }}
                          animate={{ opacity: 1 }}
                          transition={{
                            duration: 0.14,
                            delay: Math.min(idx * 0.004, 0.25),
                          }}
                        >
                          {ch}
                        </motion.span>
                      )
                    )}
                  </div>
                </div>
              </div>

              {loggedReceipt && (
                <motion.div
                  className="receipt-row"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  style={{
                    borderColor:
                      loggedReceipt.eventType === 'VERIFICATION_PASS'
                        ? 'var(--verdict-verified)'
                        : 'var(--verdict-tampered)',
                  }}
                >
                  <div className="receipt-row-head">
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                      <StampBadge
                        variant={
                          loggedReceipt.eventType === 'VERIFICATION_PASS'
                            ? 'verified'
                            : 'tampered'
                        }
                      >
                        {loggedReceipt.eventType}
                      </StampBadge>
                      <span
                        className="mono"
                        style={{ fontSize: '12px', fontWeight: 600 }}
                      >
                        LOGGED TO BLOCK #
                        {String(loggedReceipt.index).padStart(2, '0')}
                      </span>
                    </div>
                    <span className="mono muted" style={{ fontSize: '11px' }}>
                      {loggedReceipt.timestamp}
                    </span>
                  </div>
                  <div className="hash-line">
                    <span className="muted">BLOCK HASH: </span>
                    {loggedReceipt.blockHash}
                  </div>
                </motion.div>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
