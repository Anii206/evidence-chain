import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  Copy,
  FileText,
  Lock,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  GENESIS_PREV_HASH,
  computeBlockHash,
  sha256File,
} from '../lib/crypto.js';
import { saveLedger } from '../lib/store.js';
import StampBadge from './StampBadge.jsx';

const HEX_CHARS = '0123456789abcdef';

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(2)} KB (${bytes.toLocaleString()} B)`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB (${bytes.toLocaleString()} B)`;
}

export default function IntakePanel({ blocks = [], onBlockSealed, onNotify }) {
  const fileInputRef = useRef(null);
  const shouldReduceMotion = useReducedMotion();

  const [isDragging, setIsDragging] = useState(false);
  const [isHashing, setIsHashing] = useState(false);
  const [isSealing, setIsSealing] = useState(false);
  const [fileMeta, setFileMeta] = useState(null);
  const [displayedHash, setDisplayedHash] = useState('');
  const [hashError, setHashError] = useState(null);

  const [caseId, setCaseId] = useState('');
  const [exhibitId, setExhibitId] = useState('');
  const [custodian, setCustodian] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState(null);

  const [receipt, setReceipt] = useState(null);
  const [copiedField, setCopiedField] = useState(null);

  // Brief ~380ms cryptographic hex decode effect when a new file hash arrives
  useEffect(() => {
    const target = fileMeta?.hash;
    if (!target) {
      setDisplayedHash('');
      return undefined;
    }

    if (shouldReduceMotion) {
      setDisplayedHash(target);
      return undefined;
    }

    let frameId = 0;
    const duration = 380;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const lockedCount = Math.floor(progress * target.length);
      let next = '';
      for (let i = 0; i < target.length; i += 1) {
        if (i < lockedCount) {
          next += target[i];
        } else {
          next += HEX_CHARS[Math.floor(Math.random() * 16)];
        }
      }
      setDisplayedHash(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        setDisplayedHash(target);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [fileMeta?.hash, shouldReduceMotion]);

  const processFile = async (file) => {
    if (!file) return;
    setHashError(null);
    setFormError(null);
    setIsHashing(true);
    try {
      const digest = await sha256File(file);
      setFileMeta({
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        hash: digest,
      });
    } catch (err) {
      setFileMeta(null);
      setHashError(
        err instanceof Error ? err.message : 'Failed to compute file SHA-256.'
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
    const droppedFile = e.dataTransfer?.files?.[0];
    if (droppedFile) {
      processFile(droppedFile);
    }
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processFile(selected);
    }
  };

  const handleCopy = async (field, label, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      if (onNotify) {
        onNotify(`${label} copied to clipboard`);
      }
      setTimeout(() => {
        setCopiedField((curr) => (curr === field ? null : curr));
      }, 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const handleSealSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (!fileMeta?.hash) {
      setFormError(
        'Select or drop an evidence file to compute its SHA-256 fingerprint.'
      );
      return;
    }
    if (!caseId.trim()) {
      setFormError('Case ID is required (e.g., CASE-2026-042).');
      return;
    }
    if (!exhibitId.trim()) {
      setFormError('Exhibit Label is required (e.g., EXH-002).');
      return;
    }
    if (!custodian.trim()) {
      setFormError('Custodian Name & Role is required.');
      return;
    }

    setIsSealing(true);
    try {
      const prevHash =
        blocks.length > 0
          ? blocks[blocks.length - 1].blockHash
          : GENESIS_PREV_HASH;

      const payload = {
        index: blocks.length,
        timestamp: new Date().toISOString(),
        eventType: 'GENESIS_SEAL',
        caseId: caseId.trim(),
        exhibitId: exhibitId.trim(),
        fileName: fileMeta.name,
        fileSize: fileMeta.size,
        mimeType: fileMeta.mimeType,
        fileHash: fileMeta.hash,
        actor: custodian.trim(),
        custodian: custodian.trim(),
        notes: notes.trim(),
        prevHash,
      };

      const blockHash = await computeBlockHash(payload);
      const sealedBlock = { ...payload, blockHash };
      const nextBlocks = [...blocks, sealedBlock];

      saveLedger(nextBlocks);
      if (onBlockSealed) {
        onBlockSealed(nextBlocks);
      }

      setReceipt(sealedBlock);
      setFileMeta(null);
      setCaseId('');
      setExhibitId('');
      setCustodian('');
      setNotes('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to seal exhibit to ledger.'
      );
    } finally {
      setIsSealing(false);
    }
  };

  return (
    <div>
      <div className="section-kicker">SEC-01 // CRYPTO INTAKE</div>

      <div className="intake-grid">
        {/* Left focal column: Evidence dropzone + live SHA-256 decode preview */}
        <section className="panel reg-card">
          <div className="panel-header">
            <h2 className="panel-title">01A // Evidence File Fingerprint</h2>
            {fileMeta && <StampBadge variant="verified">HASH READY</StampBadge>}
          </div>

          <div className="panel-body">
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
                aria-label="Select or drop an evidence file"
              />
              <motion.div
                animate={{ y: isDragging ? -3 : 0 }}
                transition={{ duration: 0.16 }}
              >
                <Upload size={24} className="muted" aria-hidden="true" />
              </motion.div>
              <div className="dropzone-title">
                {isHashing
                  ? 'COMPUTING SHA-256 DIGEST...'
                  : isDragging
                    ? 'RELEASE TO CAPTURE FORENSIC DIGEST'
                    : 'DROP EVIDENCE FILE OR CLICK TO BROWSE'}
              </div>
              <div className="dropzone-sub">
                Any file type accepted. Bytes are hashed locally via Web Crypto API — zero server upload.
              </div>
            </motion.div>

            {hashError && (
              <div
                className="mono"
                style={{
                  marginTop: '12px',
                  padding: '10px 12px',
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

            <div style={{ marginTop: '16px', display: 'grid', gap: '10px' }}>
              <div className="meta-grid">
                <div className="meta-cell">
                  <div className="meta-label">File Name</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {fileMeta ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FileText size={12} className="muted" />
                        {fileMeta.name}
                      </span>
                    ) : (
                      <span className="muted">Awaiting file...</span>
                    )}
                  </div>
                </div>

                <div className="meta-cell">
                  <div className="meta-label">Byte Size</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {fileMeta ? (
                      formatBytes(fileMeta.size)
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </div>
                </div>

                <div className="meta-cell">
                  <div className="meta-label">MIME Type</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {fileMeta ? (
                      fileMeta.mimeType
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="meta-cell">
                <div className="meta-label">Live SHA-256 Fingerprint</div>
                <div
                  className="hash-line"
                  style={{
                    color: fileMeta
                      ? 'var(--verdict-verified)'
                      : 'var(--text-muted)',
                  }}
                >
                  {isHashing
                    ? 'Computing 256-bit digest...'
                    : fileMeta
                      ? displayedHash || fileMeta.hash
                      : '0000000000000000000000000000000000000000000000000000000000000000'}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right metadata rail: Intake dossier & seal action */}
        <section className="panel reg-card">
          <div className="panel-header">
            <h2 className="panel-title">01B // Intake Dossier &amp; Seal</h2>
            <span className="mono muted" style={{ fontSize: '11px' }}>
              NEXT BLOCK #{String(blocks.length).padStart(2, '0')}
            </span>
          </div>

          <div className="panel-body">
            <form className="form-stack" onSubmit={handleSealSubmit} noValidate>
              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="intake-case-id" className="field-label">
                    Case ID *
                  </label>
                  <input
                    id="intake-case-id"
                    type="text"
                    className="field-input"
                    placeholder="CASE-2026-042"
                    value={caseId}
                    onChange={(e) => setCaseId(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="intake-exhibit-id" className="field-label">
                    Exhibit Label *
                  </label>
                  <input
                    id="intake-exhibit-id"
                    type="text"
                    className="field-input"
                    placeholder="EXH-002"
                    value={exhibitId}
                    onChange={(e) => setExhibitId(e.target.value)}
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="intake-custodian" className="field-label">
                  Custodian Name &amp; Role *
                </label>
                <input
                  id="intake-custodian"
                  type="text"
                  className="field-input"
                  placeholder="Det. A. Verma — Lead Intake Officer (Badge #312)"
                  value={custodian}
                  onChange={(e) => setCustodian(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label htmlFor="intake-notes" className="field-label">
                  Evidence Notes
                </label>
                <textarea
                  id="intake-notes"
                  className="field-textarea"
                  placeholder="Acquisition context, source terminal, or condition remarks..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="mono"
                  style={{
                    padding: '9px 12px',
                    border: '1px solid var(--verdict-tampered)',
                    color: 'var(--verdict-tampered)',
                    fontSize: '12px',
                  }}
                >
                  {formError}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  paddingTop: '4px',
                }}
              >
                <span className="mono muted" style={{ fontSize: '11px' }}>
                  EVENT: GENESIS_SEAL
                </span>
                <motion.button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isHashing || isSealing}
                  whileTap={{ scale: 0.97 }}
                >
                  <Lock size={13} aria-hidden="true" />
                  <span>
                    {isSealing ? 'Sealing Block...' : 'Seal Exhibit to Vault'}
                  </span>
                </motion.button>
              </div>
            </form>
          </div>
        </section>
      </div>

      <AnimatePresence>
        {receipt && (
          <motion.section
            key={receipt.blockHash}
            className="receipt-card reg-card"
            aria-label="Sealed exhibit confirmation receipt"
            initial={{ opacity: 0, y: 12, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <StampBadge variant="sealed">SEALED</StampBadge>
                <span className="mono" style={{ fontSize: '12px', fontWeight: 600 }}>
                  BLOCK #{String(receipt.index).padStart(2, '0')} // {receipt.caseId} /{' '}
                  {receipt.exhibitId}
                </span>
              </div>
              <span className="mono muted" style={{ fontSize: '11px' }}>
                {receipt.timestamp}
              </span>
            </div>

            <div className="panel-body" style={{ display: 'grid', gap: '10px' }}>
              <div className="meta-grid">
                <div className="meta-cell">
                  <div className="meta-label">Artifact</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {receipt.fileName} ({formatBytes(receipt.fileSize)})
                  </div>
                </div>
                <div className="meta-cell">
                  <div className="meta-label">Sealing Custodian</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {receipt.custodian}
                  </div>
                </div>
              </div>

              <div className="receipt-row">
                <div className="receipt-row-head">
                  <span className="meta-label" style={{ marginBottom: 0 }}>
                    Block Hash (SHA-256)
                  </span>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '4px 8px', fontSize: '10px' }}
                    onClick={() =>
                      handleCopy('blockHash', 'Block Hash', receipt.blockHash)
                    }
                  >
                    {copiedField === 'blockHash' ? (
                      <>
                        <Check size={11} />
                        <span>COPIED</span>
                      </>
                    ) : (
                      <>
                        <Copy size={11} />
                        <span>COPY</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="hash-line">{receipt.blockHash}</div>
              </div>

              <div className="receipt-row">
                <div className="receipt-row-head">
                  <span className="meta-label" style={{ marginBottom: 0 }}>
                    File Hash (SHA-256)
                  </span>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '4px 8px', fontSize: '10px' }}
                    onClick={() =>
                      handleCopy('fileHash', 'File Hash', receipt.fileHash)
                    }
                  >
                    {copiedField === 'fileHash' ? (
                      <>
                        <Check size={11} />
                        <span>COPIED</span>
                      </>
                    ) : (
                      <>
                        <Copy size={11} />
                        <span>COPY</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="hash-line">{receipt.fileHash}</div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
