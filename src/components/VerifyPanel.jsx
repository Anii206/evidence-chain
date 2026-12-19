import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Binary,
  FileCheck,
  FileWarning,
  Hash,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  GENESIS_PREV_HASH,
  MAX_EVIDENCE_FILE_BYTES,
  computeBlockHash,
  sha256File,
  timingSafeEqualHex,
} from '../lib/crypto.js';
import { getRoleConfig } from '../lib/roles.js';
import { createOneByteTamperedFile } from '../lib/sampleFiles.js';
import { saveLedger } from '../lib/store.js';
import { useHashScramble } from '../lib/useHashScramble.js';
import AnimatedNumber from './AnimatedNumber.jsx';
import StampBadge from './StampBadge.jsx';

const NIBBLE_POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

function formatSizeDelta(candidateSize, expectedSize) {
  if (typeof candidateSize !== 'number' || typeof expectedSize !== 'number') {
    return '—';
  }
  const delta = candidateSize - expectedSize;
  if (delta === 0) return '0 bytes (exact size match)';
  return `${delta > 0 ? '+' : ''}${delta} bytes (${candidateSize.toLocaleString()} vs ${expectedSize.toLocaleString()} bytes)`;
}

function chunkInto8(items) {
  const chunks = [];
  for (let i = 0; i < items.length; i += 8) {
    chunks.push(items.slice(i, i + 8));
  }
  return chunks;
}

export default function VerifyPanel({
  blocks = [],
  roleId = 'field_officer',
  onBlockLogged,
  getExhibitBytes,
  onInspectBytes,
  onNotify,
}) {
  const fileInputRef = useRef(null);
  const sweepTimerRef = useRef(null);
  const hashRequestIdRef = useRef(0);
  const shouldReduceMotion = useReducedMotion();
  const roleConfig = getRoleConfig(roleId);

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

  const scrambledCandidateHash = useHashScramble(candidateMeta?.hash, 350);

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

  const cachedExhibitData = useMemo(() => {
    if (!selectedExhibit || !getExhibitBytes) return null;
    return getExhibitBytes(selectedExhibit);
  }, [selectedExhibit, getExhibitBytes]);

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
    const isMatch =
      expected.length === 64 && timingSafeEqualHex(expected, computed);

    let mismatchCount = 0;
    let diffBits = 0;
    const chars = computed.split('').map((ch, idx) => {
      const expCh = expected[idx] || '0';
      const matches = expCh === ch;
      if (!matches) {
        mismatchCount += 1;
        const a = parseInt(expCh, 16);
        const b = parseInt(ch, 16);
        if (!Number.isNaN(a) && !Number.isNaN(b)) {
          diffBits += NIBBLE_POPCOUNT[a ^ b];
        }
      }
      return { ch, matches, idx };
    });

    const avalanchePct = ((diffBits / 256) * 100).toFixed(1);

    return {
      isMatch,
      expected,
      computed,
      expectedChunks: chunkInto8(expected.split('')),
      computedChunks: chunkInto8(chars),
      mismatchCount,
      diffBits,
      avalanchePct,
      sizeDeltaBytes: candidateMeta.size - selectedExhibit.fileSize,
      sizeDeltaText: formatSizeDelta(
        candidateMeta.size,
        selectedExhibit.fileSize
      ),
    };
  }, [selectedExhibit, candidateMeta]);

  const processCandidateFile = async (file) => {
    if (!file) return;
    if (file.size > MAX_EVIDENCE_FILE_BYTES) {
      setCandidateMeta(null);
      setHashError(
        `Candidate file "${file.name}" exceeds the 50 MB client-side hashing limit.`
      );
      if (onNotify) onNotify('File rejected: exceeds 50 MB safety limit');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reqId = hashRequestIdRef.current + 1;
    hashRequestIdRef.current = reqId;
    setHashError(null);
    setLoggedReceipt(null);
    setIsHashing(true);
    try {
      const [digest, buffer] = await Promise.all([
        sha256File(file),
        file.arrayBuffer(),
      ]);
      if (reqId !== hashRequestIdRef.current) return;
      setCandidateMeta({
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        hash: digest,
        bytes: new Uint8Array(buffer),
        verifiedAt: Date.now(),
      });
      triggerScanSweep();
    } catch (err) {
      if (reqId !== hashRequestIdRef.current) return;
      setCandidateMeta(null);
      setHashError(
        err instanceof Error ? err.message : 'Failed to hash candidate file.'
      );
    } finally {
      if (reqId === hashRequestIdRef.current) {
        setIsHashing(false);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleQuickTestIntact = async () => {
    if (!selectedExhibit || !cachedExhibitData) return;
    const file = new File(
      [cachedExhibitData.bytes],
      selectedExhibit.fileName,
      { type: cachedExhibitData.mimeType || 'application/octet-stream' }
    );
    await processCandidateFile(file);
    if (onNotify) {
      onNotify(`Loaded intact bytes for ${selectedExhibit.exhibitId}`);
    }
  };

  const handleQuickTestTampered = async () => {
    if (!selectedExhibit) return;
    const sourceBytes =
      cachedExhibitData?.bytes ||
      new TextEncoder().encode(
        `Synthetic 1-byte tampered candidate for ${selectedExhibit.fileName}`
      );
    const tamperedFile = createOneByteTamperedFile(
      sourceBytes,
      selectedExhibit.fileName,
      cachedExhibitData?.mimeType
    );
    await processCandidateFile(tamperedFile);
    if (onNotify) {
      onNotify(`Simulated 1-byte alteration on ${selectedExhibit.exhibitId}`);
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
          : `Integrity check FAILED for ${selectedExhibit.exhibitId} (${candidateMeta.name}); ${comparison.mismatchCount}/64 hex chars mismatched, ${comparison.avalanchePct}% bit avalanche (${comparison.sizeDeltaText}).`,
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
        onNotify(`${eventType} logged at Block #${newBlock.index}`);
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

        {/* Top Exhibit Selector Strip */}
        <section className="panel reg-card">
          <div className="panel-header">
            <h2 className="panel-title">02A // Target Sealed Exhibit Strip</h2>
            <span className="mono muted" style={{ fontSize: '11px' }}>
              {sealedExhibits.length} SEALED EXHIBIT
              {sealedExhibits.length === 1 ? '' : 'S'}
            </span>
          </div>

          <div className="panel-body">
            <div className="verify-selector-strip">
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
                <div className="meta-grid">
                  <div className="meta-cell">
                    <div className="meta-label">Sealed Filename</div>
                    <div className="meta-value" style={{ fontSize: '12px' }}>
                      {selectedExhibit.fileName}
                    </div>
                  </div>
                  <div className="meta-cell">
                    <div className="meta-label">Sealed Size</div>
                    <div className="meta-value" style={{ fontSize: '12px' }}>
                      {selectedExhibit.fileSize?.toLocaleString()} bytes
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Central Split: Candidate Dropzone (Left) + Verdict Banner Card (Right) */}
      <div className="verify-center-split">
        <section className="panel reg-card">
          <div className="panel-header">
            <h2 className="panel-title">02B // Candidate Artifact Dropzone</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {candidateMeta && onInspectBytes && (
                <motion.button
                  type="button"
                  className="btn"
                  style={{ padding: '4px 9px', fontSize: '10px' }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() =>
                    onInspectBytes({
                      name: candidateMeta.name,
                      mimeType: candidateMeta.mimeType,
                      bytes: candidateMeta.bytes,
                    })
                  }
                >
                  <Binary size={12} aria-hidden="true" />
                  <span>Inspect Bytes</span>
                </motion.button>
              )}
              {candidateMeta && (
                <span className="mono muted" style={{ fontSize: '11px' }}>
                  {candidateMeta.size.toLocaleString()} BYTES
                </span>
              )}
            </div>
          </div>

          <div className="panel-body" style={{ display: 'grid', gap: '12px' }}>
            <motion.div
              className={`dropzone reg-card ${isDragging ? 'dropzone--active' : ''}`}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              animate={{
                scale: isDragging ? 1.008 : 1,
              }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="dropzone-input"
                onChange={handleFileChange}
                aria-label="Drop candidate file for integrity verification"
              />
              {isSweeping && (
                <motion.div
                  className="scan-sweep-line"
                  initial={{ top: '0%' }}
                  animate={{ top: '100%' }}
                  transition={{ duration: 0.32, ease: 'linear' }}
                />
              )}
              <motion.div
                animate={{ y: isDragging ? -3 : 0 }}
                transition={{ duration: 0.15 }}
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
                Drop any candidate file or run a 1-click integrity test below.
              </div>
            </motion.div>

            {/* 1-Click Quick-Test Pills */}
            <div className="sample-pills" aria-label="Quick integrity test controls">
              <button
                type="button"
                className="sample-pill sample-pill--intact"
                onClick={handleQuickTestIntact}
                disabled={isHashing || !selectedExhibit || !cachedExhibitData}
                title={
                  cachedExhibitData
                    ? 'Hash exact sealed original bytes in memory'
                    : 'Original file bytes unavailable from previous session; drop file manually'
                }
              >
                Test Intact File
              </button>
              <button
                type="button"
                className="sample-pill sample-pill--tampered"
                onClick={handleQuickTestTampered}
                disabled={isHashing || !selectedExhibit}
                title="Flip 1 byte in memory and run live SHA-256 comparison"
              >
                Test Tampered File (1 Byte Altered)
              </button>
            </div>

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

        {/* Right: Scanline Sweep & Live Verdict Banner Card */}
        <AnimatePresence mode="wait">
          {!candidateMeta && (
            <motion.section
              key="verdict-standby"
              className="verify-verdict-card reg-card"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <div className="panel-header">
                <h2 className="panel-title">02C // Verification Verdict</h2>
                <span className="mono muted" style={{ fontSize: '11px' }}>
                  STANDBY
                </span>
              </div>
              <div
                className="panel-body"
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                <div className="mono muted" style={{ fontSize: '12px' }}>
                  AWAITING CANDIDATE ARTIFACT...
                </div>
                <div className="muted" style={{ fontSize: '12px' }}>
                  Drop any file or click{' '}
                  <span className="mono">Test Tampered File (1 Byte Altered)</span>{' '}
                  to compute a live SHA-256 digest and inspect the avalanche
                  effect against{' '}
                  <span className="mono">
                    {selectedExhibit?.exhibitId || 'the sealed exhibit'}
                  </span>
                  .
                </div>
              </div>
            </motion.section>
          )}

          {candidateMeta && isSweeping && (
            <motion.section
              key="verdict-sweeping"
              className="verify-verdict-card reg-card"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
            >
              <motion.div
                className="scan-sweep-line"
                initial={{ top: '0%' }}
                animate={{ top: '100%' }}
                transition={{ duration: 0.32, ease: 'linear' }}
              />
              <div className="panel-header">
                <h2 className="panel-title">02C // Verification Verdict</h2>
                <span
                  className="mono"
                  style={{ fontSize: '11px', color: 'var(--verdict-verified)' }}
                >
                  SCANNING...
                </span>
              </div>
              <div
                className="panel-body"
                style={{
                  flex: 1,
                  display: 'grid',
                  alignContent: 'center',
                  gap: '10px',
                }}
              >
                <div
                  className="mono"
                  style={{ fontSize: '12px', letterSpacing: '0.08em' }}
                >
                  DECODING &amp; COMPARING 256-BIT DIGEST...
                </div>
                <div
                  className="hash-line"
                  style={{ color: 'var(--verdict-verified)' }}
                >
                  {scrambledCandidateHash}
                </div>
              </div>
            </motion.section>
          )}

          {candidateMeta && !isSweeping && comparison && selectedExhibit && (
            <motion.section
              key={`verdict-${candidateMeta.verifiedAt}-${selectedExhibit.key}-${comparison.isMatch}`}
              className={`verify-verdict-card reg-card ${
                comparison.isMatch
                  ? 'verify-verdict-card--intact'
                  : 'verify-verdict-card--tampered'
              }`}
              aria-live="polite"
              initial={{ opacity: 0 }}
              animate={
                comparison.isMatch
                  ? {
                      opacity: 1,
                      boxShadow: [
                        'inset 0 2px 0 0 rgba(16, 185, 129, 0.2)',
                        'inset 0 3px 16px 0 rgba(16, 185, 129, 0.45)',
                        'inset 0 1px 0 0 rgba(16, 185, 129, 0.25)',
                      ],
                    }
                  : {
                      opacity: 1,
                      x: [0, -7, 7, -4, 4, 0],
                    }
              }
              exit={{ opacity: 0 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="panel-header">
                <StampBadge variant={comparison.isMatch ? 'verified' : 'tampered'}>
                  {comparison.isMatch
                    ? 'INTACT / VERIFIED'
                    : 'TAMPERED / MISMATCH'}
                </StampBadge>

                <span
                  className="mono"
                  style={{
                    fontSize: '11px',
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
                      <FileCheck size={13} />
                      64 / 64 MATCH
                    </span>
                  ) : (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FileWarning size={13} />
                      {comparison.mismatchCount} / 64 MISMATCHED
                    </span>
                  )}
                </span>
              </div>

              <div className="panel-body" style={{ display: 'grid', gap: '12px' }}>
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
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    paddingTop: '4px',
                  }}
                >
                  <span className="mono muted" style={{ fontSize: '11px' }}>
                    AUDIT EVENT:{' '}
                    {comparison.isMatch
                      ? 'VERIFICATION_PASS'
                      : 'VERIFICATION_FAIL'}
                  </span>

                  <motion.button
                    type="button"
                    className={`btn ${comparison.isMatch ? 'btn-verify' : 'btn-primary'}`}
                    onClick={handleLogVerification}
                    disabled={isLogging || !roleConfig.canLogVerify}
                    title={
                      roleConfig.canLogVerify
                        ? 'Append verification audit block to ledger'
                        : 'Read-only in COURT AUDITOR mode'
                    }
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                  >
                    {comparison.isMatch ? (
                      <ShieldCheck size={13} aria-hidden="true" />
                    ) : (
                      <ShieldAlert size={13} aria-hidden="true" />
                    )}
                    <span>
                      {!roleConfig.canLogVerify
                        ? 'Audit Logging Restricted'
                        : isLogging
                          ? 'Recording Event...'
                          : 'Log Verification Event to Ledger'}
                    </span>
                  </motion.button>
                </div>

                {loggedReceipt && (
                  <motion.div
                    className="receipt-row"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    style={{
                      borderColor:
                        loggedReceipt.eventType === 'VERIFICATION_PASS'
                          ? 'var(--verdict-verified)'
                          : 'var(--verdict-tampered)',
                    }}
                  >
                    <div className="receipt-row-head">
                      <StampBadge
                        variant={
                          loggedReceipt.eventType === 'VERIFICATION_PASS'
                            ? 'verified'
                            : 'tampered'
                        }
                      >
                        {loggedReceipt.eventType}
                      </StampBadge>
                      <span className="mono muted" style={{ fontSize: '11px' }}>
                        BLOCK #{String(loggedReceipt.index).padStart(2, '0')}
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

      {/* Bottom Full-Width Side-by-Side Expected vs Computed Hash Avalanche Inspector */}
      {!isSweeping && comparison && candidateMeta && selectedExhibit && (
        <motion.section
          key={`diff-${candidateMeta.verifiedAt}-${selectedExhibit.key}`}
          className="panel reg-card"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          <div className="panel-header">
            <h2 className="panel-title">
              02D // Visual Hash Avalanche &amp; Byte-Diff Inspector
            </h2>
            <span
              className="mono"
              style={{
                fontSize: '11px',
                color: comparison.isMatch
                  ? 'var(--verdict-verified)'
                  : 'var(--verdict-tampered)',
              }}
            >
              {comparison.mismatchCount} / 64 HEX CHARS CHANGED
            </span>
          </div>

          <div className="panel-body">
            {/* Avalanche Telemetry Mini-Bar */}
            <div className="avalanche-bar">
              <div className="avalanche-metrics">
                <span>
                  <span className="muted">HEX DIFFERENCE: </span>
                  <strong
                    style={{
                      color: comparison.isMatch
                        ? 'var(--verdict-verified)'
                        : 'var(--verdict-tampered)',
                    }}
                  >
                    {comparison.mismatchCount} / 64 hex chars changed
                  </strong>
                </span>
                <span>
                  <span className="muted">BIT-FLIP AVALANCHE: </span>
                  <strong
                    style={{
                      color: comparison.isMatch
                        ? 'var(--verdict-verified)'
                        : 'var(--verdict-tampered)',
                    }}
                  >
                    {comparison.diffBits} / 256 bits (
                    <AnimatedNumber
                      value={Number(comparison.avalanchePct)}
                      decimals={1}
                      suffix="%"
                    />
                    )
                  </strong>
                </span>
              </div>

              <div className="avalanche-meter">
                <span className="muted" style={{ fontSize: '10px' }}>
                  DIFF METER
                </span>
                <div className="avalanche-track" aria-hidden="true">
                  <motion.div
                    className="avalanche-fill"
                    initial={{ width: 0 }}
                    animate={{ width: `${comparison.avalanchePct}%` }}
                    transition={{ duration: 0.28, ease: 'easeOut' }}
                    style={{
                      backgroundColor: comparison.isMatch
                        ? 'var(--verdict-verified)'
                        : 'var(--verdict-tampered)',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="hash-diff-side-by-side">
              <div className="hash-diff-cell">
                <div
                  className="meta-label"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Hash size={11} />
                  <span>Expected Hash (Sealed {selectedExhibit.exhibitId})</span>
                </div>
                <div className="hash-chunks">
                  {comparison.expectedChunks.map((chunk, cIdx) => (
                    <span
                      key={cIdx}
                      className="hash-chunk"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {chunk.join('')}
                    </span>
                  ))}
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
                    <span>Computed Hash (Candidate Artifact)</span>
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
                  className="hash-chunks"
                  aria-label="Computed SHA-256 character diff in 8-char chunks"
                >
                  {comparison.computedChunks.map((chunk, cIdx) => (
                    <span key={cIdx} className="hash-chunk">
                      {chunk.map(({ ch, matches, idx }) =>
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
                            className="hash-char-chip-mismatch"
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
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </motion.section>
      )}
    </div>
  );
}
