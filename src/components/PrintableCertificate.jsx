import { useEffect, useMemo, useState } from 'react';
import { buildMerkleTree } from '../lib/crypto.js';

export default function PrintableCertificate({
  blocks = [],
  focusExhibit = null,
  verdict = null,
}) {
  const [merkleRoot, setMerkleRoot] = useState('—');

  const reportBlocks = useMemo(() => {
    return focusExhibit
      ? blocks.filter(
          (b) =>
            b.caseId === focusExhibit.caseId &&
            b.exhibitId === focusExhibit.exhibitId
        )
      : blocks;
  }, [blocks, focusExhibit]);

  const exhibitDigests = useMemo(() => {
    const map = new Map();
    for (const b of blocks) {
      const key = `${b.caseId || ''}::${b.exhibitId || ''}`;
      if (!map.has(key) || b.eventType === 'GENESIS_SEAL') {
        map.set(key, b.fileHash);
      }
    }
    return Array.from(map.values()).filter(Boolean);
  }, [blocks]);

  useEffect(() => {
    let cancelled = false;
    buildMerkleTree(exhibitDigests).then((res) => {
      if (!cancelled) {
        setMerkleRoot(res.root || '—');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [exhibitDigests]);

  const generatedAt = new Date().toISOString();
  const headHash =
    reportBlocks.length > 0
      ? reportBlocks[reportBlocks.length - 1].blockHash
      : '—';

  const primaryGenesis =
    reportBlocks.find((b) => b.eventType === 'GENESIS_SEAL') || reportBlocks[0];

  const caseIds = Array.from(
    new Set(reportBlocks.map((b) => b.caseId).filter(Boolean))
  ).join(', ');
  const exhibitIds = Array.from(
    new Set(reportBlocks.map((b) => b.exhibitId).filter(Boolean))
  ).join(', ');

  const statusText = verdict
    ? verdict.valid
      ? `VERIFIED INTACT (${verdict.checkedCount}/${verdict.totalBlocks} BLOCKS)`
      : `TAMPERED / BROKEN AT BLOCK #${verdict.brokenIndex}`
    : 'UNAUDITED SNAPSHOT (RUN VERIFY FULL LEDGER PRIOR TO ARCHIVAL)';

  return (
    <section className="print-only" aria-hidden="true">
      <div className="print-header">
        <div>
          <h1 className="print-title">
            DIGITAL EVIDENCE CHAIN-OF-CUSTODY CERTIFICATE
          </h1>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '9pt',
              marginTop: '4px',
              fontWeight: 700,
            }}
          >
            (SIMULATION — SYNTHETIC DATA ONLY) // EVIDENCECHAIN FOR01
          </div>
        </div>
        <div
          style={{
            border: '2px solid #000000',
            padding: '4px 10px',
            fontFamily: 'var(--font-mono)',
            fontSize: '9pt',
            fontWeight: 700,
          }}
        >
          {verdict ? (verdict.valid ? 'INTACT' : 'TAMPERED') : 'RECORD'}
        </div>
      </div>

      <div className="print-meta">
        <div>
          <strong>CASE ID(S):</strong> {caseIds || '—'}
        </div>
        <div>
          <strong>EXHIBIT ID(S):</strong> {exhibitIds || '—'}
        </div>
        <div>
          <strong>SEALED SHA-256 DIGEST:</strong>{' '}
          {primaryGenesis?.fileHash || '—'}
        </div>
        <div>
          <strong>CASE MERKLE ROOT:</strong> {merkleRoot}
        </div>
        <div>
          <strong>LEDGER STATUS:</strong> {statusText}
        </div>
        <div>
          <strong>GENERATED (UTC):</strong> {generatedAt}
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <strong>HEAD BLOCK HASH:</strong> {headHash}
        </div>
      </div>

      <table className="print-table">
        <thead>
          <tr>
            <th>Idx</th>
            <th>Timestamp (UTC)</th>
            <th>Event</th>
            <th>Case / Exhibit</th>
            <th>Artifact &amp; File SHA-256</th>
            <th>Custodian / Notes</th>
            <th>Prev → Block Hash</th>
          </tr>
        </thead>
        <tbody>
          {reportBlocks.map((b) => (
            <tr key={`${b.index}-${b.blockHash}`}>
              <td>#{b.index}</td>
              <td>{b.timestamp}</td>
              <td>{b.eventType}</td>
              <td>
                {b.caseId}
                <br />
                {b.exhibitId}
              </td>
              <td>
                {b.fileName} ({b.fileSize} B)
                <br />
                {b.fileHash}
              </td>
              <td>
                {b.fromCustodian && b.toCustodian
                  ? `From: ${b.fromCustodian} -> To: ${b.toCustodian}`
                  : b.custodian || b.actor}
                {b.notes ? `\nNotes: ${b.notes}` : ''}
              </td>
              <td>
                prev: {b.prevHash}
                <br />
                curr: {b.blockHash}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="print-attestation">
        <div style={{ fontWeight: 700, marginBottom: '6px' }}>
          CUSTODIAN ATTESTATION &amp; INTEGRITY CERTIFICATION (ISO/IEC 27037 &amp;
          BSA SEC. 63 WORKFLOW SIMULATION)
        </div>
        <div>
          I hereby attest that the digital artifact(s) listed above were
          acquired, sealed via client-side SHA-256 hashing, and transferred
          across the custody chain recorded in this certificate without
          unauthorized alteration. All hashes were recomputed deterministically
          and linked from genesis ({reportBlocks[0]?.prevHash?.slice(0, 12) || '000000000000'}…)
          to head ({headHash.slice(0, 12)}…).
        </div>

        <div className="print-sig-grid">
          <div className="print-sig-line">
            CUSTODIAN NAME / BADGE ID
          </div>
          <div className="print-sig-line">
            AUTHORIZED SIGNATURE
          </div>
          <div className="print-sig-line">
            DATE &amp; UTC TIMESTAMP
          </div>
        </div>
      </div>

      <div className="print-footer">
        <span>VERIFIED VIA CLIENT-SIDE WEB CRYPTO API (SHA-256)</span>
        <span>EVIDENCECHAIN // FOR01 — DECODEP HACKDAY 2.0 (SYNTHETIC SIMULATION)</span>
      </div>
    </section>
  );
}
