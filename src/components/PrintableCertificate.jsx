export default function PrintableCertificate({ blocks = [], focusExhibit = null, verdict = null }) {
  const reportBlocks = focusExhibit
    ? blocks.filter(
        (b) =>
          b.caseId === focusExhibit.caseId &&
          b.exhibitId === focusExhibit.exhibitId
      )
    : blocks;

  const generatedAt = new Date().toISOString();
  const headHash =
    reportBlocks.length > 0
      ? reportBlocks[reportBlocks.length - 1].blockHash
      : '—';

  const statusText = verdict
    ? verdict.valid
      ? `VERIFIED INTACT (${verdict.checkedCount}/${verdict.totalBlocks} BLOCKS)`
      : `TAMPERED / BROKEN AT BLOCK #${verdict.brokenIndex}`
    : 'UNAUDITED SNAPSHOT (CLICK VERIFY FULL LEDGER PRIOR TO ARCHIVAL)';

  return (
    <section className="print-only" aria-hidden="true">
      <div className="print-header">
        <div>
          <h1 className="print-title">
            EVIDENCECHAIN // FOR01 — CHAIN OF CUSTODY CERTIFICATE
          </h1>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '9pt', marginTop: '4px' }}>
            CRYPTOGRAPHIC INTEGRITY &amp; CUSTODY AUDIT RECORD (SYNTHETIC SIMULATION)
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
          <strong>SCOPE:</strong>{' '}
          {focusExhibit
            ? `${focusExhibit.caseId} / ${focusExhibit.exhibitId}`
            : `FULL VAULT LEDGER (${reportBlocks.length} BLOCKS)`}
        </div>
        <div>
          <strong>GENERATED (UTC):</strong> {generatedAt}
        </div>
        <div>
          <strong>LEDGER STATUS:</strong> {statusText}
        </div>
        <div>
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

      <div className="print-footer">
        <span>VERIFIED VIA CLIENT-SIDE WEB CRYPTO API (SHA-256)</span>
        <span>EVIDENCECHAIN // FOR01 — DECODEP HACKDAY 2.0</span>
      </div>
    </section>
  );
}
