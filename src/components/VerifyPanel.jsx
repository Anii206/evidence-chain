import { useEffect, useMemo, useRef, useState } from 'react';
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

export default function VerifyPanel({ blocks = [], onBlockLogged }) {
  const fileInputRef = useRef(null);

  // Build unique sealed exhibits keyed by caseId + exhibitId, preferring GENESIS_SEAL
  const sealedExhibits = useMemo(() => {
    const map = new Map();
    for (const block of blocks) {
      const key = `${block.caseId || ''}::${block.exhibitId || ''}`;
      if (!map.has(key) || block.eventType === 'GENESIS_SEAL') {
        if (!map.has(key)) {
          map.set(key, { key, ...block });
        } else if (map.get(key).eventType !== 'GENESIS_SEAL') {
          map.set(key, { key, ...block });
        }
      }
    }
    return Array.from(map.values());
  }, [blocks]);

  const [selectedKey, setSelectedKey] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isHashing, setIsHashing] = useState(false);
  const [isLogging, setIsLogging] = useState(false);
  const [candidateMeta, setCandidateMeta] = useState(null);
  const [hashError, setHashError] = useState(null);
  const [auditorName, setAuditorName] = useState('');
  const [loggedReceipt, setLoggedReceipt] = useState(null);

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
      });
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
      <div className="verify-top-grid">
        {/* Left: Target Sealed Exhibit Selector */}
        <section className="panel">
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

        {/* Right: Candidate File Dropzone */}
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">02B // Candidate Artifact Check</h2>
            {candidateMeta && (
              <span className="mono muted" style={{ fontSize: '11px' }}>
                {candidateMeta.size.toLocaleString()} BYTES
              </span>
            )}
          </div>

          <div className="panel-body" style={{ display: 'grid', gap: '14px' }}>
            <div
              className={`dropzone ${isDragging ? 'dropzone--active' : ''}`}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="dropzone-input"
                onChange={handleFileChange}
                aria-label="Drop candidate file for integrity verification"
              />
              <Upload size={22} className="muted" aria-hidden="true" />
              <div className="dropzone-title">
                {isHashing
                  ? 'COMPUTING CANDIDATE SHA-256...'
                  : 'DROP CANDIDATE FILE TO VERIFY INTEGRITY'}
              </div>
              <div className="dropzone-sub">
                Try dropping witness_statement_01.txt vs witness_statement_01_TAMPERED.txt to inspect the avalanche diff.
              </div>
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
      </div>

      {/* Verdict + Byte-Level / Hex-Char Avalanche Diff */}
      {comparison && candidateMeta && selectedExhibit && (
        <section
          className={`verify-verdict-panel ${
            comparison.isMatch
              ? 'verify-verdict-panel--intact'
              : 'verify-verdict-panel--tampered'
          }`}
          aria-live="polite"
        >
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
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
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <FileCheck size={14} />
                    64 / 64 HEX CHARACTERS MATCH
                  </span>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <FileWarning size={14} />
                    {comparison.mismatchCount} / 64 HEX CHARACTERS MISMATCHED
                  </span>
                )}
              </span>
            </div>

            <button
              type="button"
              className={`btn ${comparison.isMatch ? 'btn-verify' : 'btn-primary'}`}
              onClick={handleLogVerification}
              disabled={isLogging}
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
            </button>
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
                  {comparison.isMatch ? 'VERIFICATION_PASS' : 'VERIFICATION_FAIL'}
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
                <div className="hash-diff-chars" style={{ color: 'var(--text-primary)' }}>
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
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Hash size={11} />
                    <span>Computed Hash (Candidate File — Mismatched Nibbles Highlighted)</span>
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
                <div className="hash-diff-chars" aria-label="Computed SHA-256 character diff">
                  {comparison.chars.map(({ ch, matches, idx }) => (
                    <span
                      key={idx}
                      className={
                        matches
                          ? comparison.isMatch
                            ? 'hash-char-match--full'
                            : 'hash-char-match'
                          : 'hash-char-mismatch'
                      }
                    >
                      {ch}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {loggedReceipt && (
              <div
                className="receipt-row"
                style={{
                  borderColor:
                    loggedReceipt.eventType === 'VERIFICATION_PASS'
                      ? 'var(--verdict-verified)'
                      : 'var(--verdict-tampered)',
                }}
              >
                <div className="receipt-row-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <StampBadge
                      variant={
                        loggedReceipt.eventType === 'VERIFICATION_PASS'
                          ? 'verified'
                          : 'tampered'
                      }
                    >
                      {loggedReceipt.eventType}
                    </StampBadge>
                    <span className="mono" style={{ fontSize: '12px', fontWeight: 600 }}>
                      LOGGED TO BLOCK #{String(loggedReceipt.index).padStart(2, '0')}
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
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
