/**
 * In-memory synthetic sample evidence payloads for 1-click judge/demo testing.
 * Byte-for-byte identical to files under sample-evidence/.
 */

export const SAMPLE_FILES = {
  witness: {
    key: 'witness',
    fileName: 'witness_statement_01.txt',
    mimeType: 'text/plain',
    content:
      'On 19 Dec 2026 at 08:15 IST, badge #402 entered Storage Room B.',
    suggestedCaseId: 'CASE-2026-042',
    suggestedCustodian: 'Det. A. Verma — Intake Officer (Badge #312)',
    suggestedNotes:
      'Synthetic witness statement captured at Storage Room B intake terminal.',
  },
  serverLog: {
    key: 'serverLog',
    fileName: 'server_access_excerpt.csv',
    mimeType: 'text/csv',
    content: [
      'timestamp_utc,badge_id,username,source_ip,terminal_id,auth_result',
      '2026-12-19T02:44:12Z,402,r.sharma,10.24.8.14,VAULT-TERM-02,GRANTED',
      '2026-12-19T02:45:03Z,402,r.sharma,10.24.8.14,STORAGE-DOOR-B,GRANTED',
      '2026-12-19T02:51:40Z,118,r.kulkarni,10.24.1.9,INTAKE-WS-01,GRANTED',
      '2026-12-19T03:12:08Z,999,unknown_guest,192.168.44.71,VAULT-TERM-02,DENIED',
      '2026-12-19T03:35:19Z,204,m.deshmukh,10.24.4.22,FORENSIC-LAB-03,GRANTED',
      '',
    ].join('\n'),
    suggestedCaseId: 'CASE-2026-042',
    suggestedCustodian: 'SysAdmin K. Rao — SOC Forensics (Badge #409)',
    suggestedNotes:
      'Five-row authentication excerpt exported from vault access controller.',
  },
};

export function createSampleFile(sampleKey) {
  const spec = SAMPLE_FILES[sampleKey];
  if (!spec) {
    throw new Error(`Unknown sample key: ${sampleKey}`);
  }
  return new File([spec.content], spec.fileName, { type: spec.mimeType });
}

/**
 * Create a 1-byte-altered File from raw bytes (or UTF-8 string) in memory.
 */
export function createOneByteTamperedFile(originalBytes, fileName, mimeType) {
  const copy = new Uint8Array(originalBytes);
  if (copy.length === 0) {
    return new File([new Uint8Array([0x01])], fileName, { type: mimeType });
  }
  // Flip a single bit in a middle byte (or byte 0) while preserving exact byte length
  const targetIndex = Math.min(Math.floor(copy.length / 2), copy.length - 1);
  copy[targetIndex] = copy[targetIndex] ^ 0x01;
  return new File([copy], `${fileName}`, {
    type: mimeType || 'application/octet-stream',
  });
}

/**
 * Match a sealed block's fileHash/fileName against built-in synthetic samples.
 */
export function getBuiltInSampleBytes(fileName) {
  const match = Object.values(SAMPLE_FILES).find(
    (item) => item.fileName === fileName
  );
  if (!match) return null;
  return {
    bytes: new TextEncoder().encode(match.content),
    mimeType: match.mimeType,
  };
}
