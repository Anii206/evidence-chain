import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Binary,
  Check,
  Copy,
  FileText,
  Lock,
  Printer,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  GENESIS_PREV_HASH,
  MAX_EVIDENCE_FILE_BYTES,
  computeBlockHash,
  sha256File,
} from '../lib/crypto.js';
import { getRoleConfig } from '../lib/roles.js';
import { SAMPLE_FILES, createSampleFile } from '../lib/sampleFiles.js';
import { saveLedger } from '../lib/store.js';
import { useHashScramble } from '../lib/useHashScramble.js';
import StampBadge from './StampBadge.jsx';

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(2)} KB (${bytes.toLocaleString()} B)`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB (${bytes.toLocaleString()} B)`;
}

function getNextExhibitLabel(blocks) {
  const uniqueExhibits = new Set(blocks.map((b) => b.exhibitId).filter(Boolean));
  const nextNum = uniqueExhibits.size + 1;
  return `EXH-${String(nextNum).padStart(3, '0')}`;
}

export default function IntakePanel({
  blocks = [],
  roleId = 'field_officer',
  onBlockSealed,
  onCacheBytes,
  onInspectBytes,
  onPrintCertificate,
  onNotify,
}) {
  const fileInputRef = useRef(null);
  const hashRequestIdRef = useRef(0);
  const roleConfig = getRoleConfig(roleId);

  const [isDragging, setIsDragging] = useState(false);
  const [isHashing, setIsHashing] = useState(false);
  const [isSealing, setIsSealing] = useState(false);
  const [fileMeta, setFileMeta] = useState(null);
  const [hashError, setHashError] = useState(null);

  const [caseId, setCaseId] = useState('');
  const [exhibitId, setExhibitId] = useState('');
  const [custodian, setCustodian] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState(null);

  const [receipt, setReceipt] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [hashFlash, setHashFlash] = useState(false);

  const displayedHash = useHashScramble(fileMeta?.hash, 350);

  useEffect(() => {
    if (!fileMeta?.hash) {
      setHashFlash(false);
      return undefined;
    }
    setHashFlash(false);
    const t1 = setTimeout(() => setHashFlash(true), 360);
    const t2 = setTimeout(() => setHashFlash(false), 760);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [fileMeta?.hash]);

  const processFile = async (file) => {
    if (!file) return;
    if (file.size > MAX_EVIDENCE_FILE_BYTES) {
      setFileMeta(null);
      setHashError(
        `File "${file.name}" (${formatBytes(file.size)}) exceeds the 50 MB client-side hashing limit.`
      );
      if (onNotify) onNotify('File rejected: exceeds 50 MB safety limit');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reqId = hashRequestIdRef.current + 1;
    hashRequestIdRef.current = reqId;
    setHashError(null);
    setFormError(null);
    setIsHashing(true);
    try {
      const [digest, buffer] = await Promise.all([
        sha256File(file),
        file.arrayBuffer(),
      ]);
      if (reqId !== hashRequestIdRef.current) return;
      const mimeType = file.type || 'application/octet-stream';
      const rawBytes = new Uint8Array(buffer);
      if (onCacheBytes) {
        onCacheBytes(digest, rawBytes, mimeType);
      }
      setFileMeta({
        name: file.name,
        size: file.size,
        mimeType,
        hash: digest,
        bytes: rawBytes,
      });
    } catch (err) {
      if (reqId !== hashRequestIdRef.current) return;
      setFileMeta(null);
      setHashError(
        err instanceof Error ? err.message : 'Failed to compute file SHA-256.'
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

  const handleLoadSample = async (sampleKey) => {
    const spec = SAMPLE_FILES[sampleKey];
    if (!spec) return;
    const file = createSampleFile(sampleKey);
    await processFile(file);

    setCaseId((prev) => prev || spec.suggestedCaseId);
    setExhibitId((prev) => prev || getNextExhibitLabel(blocks));
    setCustodian((prev) => prev || spec.suggestedCustodian);
    setNotes((prev) => prev || spec.suggestedNotes);

    if (onNotify) {
      onNotify(`Loaded sample: ${spec.fileName}`);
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
      // Clipboard API unavailable
    }
  };

  const handleSealSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (!roleConfig.canSeal) {
      setFormError(
        `ROLE RESTRICTED: ${roleConfig.label} cannot seal new exhibits. Switch to FIELD OFFICER.`
      );
      return;
    }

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
      if (onNotify) {
        onNotify(`Sealed ${sealedBlock.exhibitId} at Block #${sealedBlock.index}`);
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

      {!roleConfig.canSeal && (
        <div className="role-restricted-banner" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <StampBadge variant="transfer" animateSlam={false}>
              ROLE RESTRICTED
            </StampBadge>
            <span>
              <strong>{roleConfig.label}</strong> clearance cannot seal new intake
              exhibits. File hashing &amp; byte inspection remain available.
            </span>
          </div>
        </div>
      )}

      {/* 60/40 Split with first-load stagger */}
      <motion.div
        className="intake-grid"
        initial="hidden"
        animate="visible"
        variants={{
          hidden: { opacity: 0 },
          visible: {
            opacity: 1,
            transition: { staggerChildren: 0.05 },
          },
        }}
      >
        {/* Left 60%: Tactile dropzone + 1-click samples + live SHA-256 readout card */}
        <motion.section
          className="panel reg-card"
          variants={{
            hidden: { opacity: 0, y: 10 },
            visible: {
              opacity: 1,
              y: 0,
              transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
            },
          }}
        >
          <div className="panel-header">
            <h2 className="panel-title">01A // Evidence File Fingerprint</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {fileMeta && onInspectBytes && (
                <motion.button
                  type="button"
                  className="btn"
                  style={{ padding: '4px 9px', fontSize: '10px' }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() =>
                    onInspectBytes({
                      name: fileMeta.name,
                      mimeType: fileMeta.mimeType,
                      bytes: fileMeta.bytes,
                    })
                  }
                >
                  <Binary size={12} aria-hidden="true" />
                  <span>Inspect Bytes</span>
                </motion.button>
              )}
              {fileMeta && <StampBadge variant="verified">HASH READY</StampBadge>}
            </div>
          </div>

          <div className="panel-body">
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
                aria-label="Select or drop an evidence file"
              />
              <motion.div
                animate={{ y: isDragging ? -3 : 0 }}
                transition={{ duration: 0.15 }}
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
                Any file type accepted. Raw bytes are hashed locally via Web
                Crypto API — zero server upload.
              </div>
            </motion.div>

            {/* 1-Click Sample Loaders */}
            <div className="sample-pills" aria-label="Quick-load sample files">
              <button
                type="button"
                className="sample-pill"
                onClick={() => handleLoadSample('witness')}
                disabled={isHashing}
              >
                + Load Sample: witness_statement_01.txt
              </button>
              <button
                type="button"
                className="sample-pill"
                onClick={() => handleLoadSample('serverLog')}
                disabled={isHashing}
              >
                + Load Sample: server_access_excerpt.csv
              </button>
            </div>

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

            <div style={{ marginTop: '14px', display: 'grid', gap: '10px' }}>
              <div className="meta-grid">
                <div className={`meta-cell ${hashFlash ? 'hash-well-flash' : ''}`}>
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

                <div className={`meta-cell ${hashFlash ? 'hash-well-flash' : ''}`}>
                  <div className="meta-label">Byte Size</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {fileMeta ? (
                      formatBytes(fileMeta.size)
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </div>
                </div>

                <div className={`meta-cell ${hashFlash ? 'hash-well-flash' : ''}`}>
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

              <div className={`meta-cell ${hashFlash ? 'hash-well-flash' : ''}`}>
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
                      ? displayedHash
                      : '0000000000000000000000000000000000000000000000000000000000000000'}
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Right 40%: Case/Exhibit metadata form + Seal button */}
        <motion.section
          className="panel reg-card"
          variants={{
            hidden: { opacity: 0, y: 10 },
            visible: {
              opacity: 1,
              y: 0,
              transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
            },
          }}
        >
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
                  disabled={isHashing || isSealing || !roleConfig.canSeal}
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                >
                  <Lock size={13} aria-hidden="true" />
                  <span>
                    {!roleConfig.canSeal
                      ? 'Intake Restricted'
                      : isSealing
                        ? 'Sealing Block...'
                        : 'Seal Exhibit to Vault'}
                  </span>
                </motion.button>
              </div>
            </form>
          </div>
        </motion.section>
      </motion.div>

      <AnimatePresence>
        {receipt && (
          <motion.section
            key={receipt.blockHash}
            className="receipt-card reg-card"
            aria-label="Sealed exhibit confirmation receipt"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <StampBadge variant="sealed">SEALED</StampBadge>
                <span className="mono" style={{ fontSize: '12px', fontWeight: 600 }}>
                  BLOCK #{String(receipt.index).padStart(2, '0')} // {receipt.caseId} /{' '}
                  {receipt.exhibitId}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span className="mono muted" style={{ fontSize: '11px' }}>
                  {receipt.timestamp}
                </span>
                {onPrintCertificate && (
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '5px 9px', fontSize: '10px' }}
                    onClick={() =>
                      onPrintCertificate({
                        caseId: receipt.caseId,
                        exhibitId: receipt.exhibitId,
                      })
                    }
                  >
                    <Printer size={12} aria-hidden="true" />
                    <span>Print / Save PDF Certificate</span>
                  </button>
                )}
              </div>
            </div>

            <div className="panel-body" style={{ display: 'grid', gap: '10px' }}>
              <div className="meta-grid">
                <div className={`meta-cell ${hashFlash ? 'hash-well-flash' : ''}`}>
                  <div className="meta-label">Artifact</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {receipt.fileName} ({formatBytes(receipt.fileSize)})
                  </div>
                </div>
                <div className={`meta-cell ${hashFlash ? 'hash-well-flash' : ''}`}>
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
