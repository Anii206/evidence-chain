import {
  GENESIS_PREV_HASH,
  computeBlockHash,
  sha256String,
} from './crypto.js';

export const LEDGER_STORAGE_KEY = 'evidencechain_v1_ledger';

const DEMO_WITNESS_CONTENT =
  'On 19 Dec 2026 at 08:15 IST, badge #402 entered Storage Room B.';

let storageWarningHandler = null;

/**
 * Register a callback to surface storage warnings (corruption, QuotaExceededError).
 * @param {((message: string) => void) | null} handler
 */
export function setStorageWarningHandler(handler) {
  storageWarningHandler = typeof handler === 'function' ? handler : null;
}

function notifyStorageWarning(message) {
  if (storageWarningHandler) {
    storageWarningHandler(message);
  }
}

function isValidBlockShape(block) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    return false;
  }
  const requiredStrings = [
    'timestamp',
    'eventType',
    'caseId',
    'exhibitId',
    'fileName',
    'fileHash',
    'prevHash',
    'blockHash',
  ];
  for (const key of requiredStrings) {
    if (typeof block[key] !== 'string') {
      return false;
    }
  }
  return typeof block.index === 'number' && Number.isFinite(block.index);
}

function isValidLedgerSchema(data) {
  return (
    Array.isArray(data) &&
    data.length > 0 &&
    data.every((item) => isValidBlockShape(item))
  );
}

async function createDemoSeedBlocks() {
  const fileHash = await sha256String(DEMO_WITNESS_CONTENT);
  const fileSize = new TextEncoder().encode(DEMO_WITNESS_CONTENT).length;

  const genesisPayload = {
    index: 0,
    timestamp: '2026-12-19T08:20:00.000Z',
    eventType: 'GENESIS_SEAL',
    caseId: 'CASE-2026-041',
    exhibitId: 'EXH-001',
    fileName: 'witness_statement_01.txt',
    fileSize,
    fileHash,
    actor: 'Det. R. Kulkarni (Badge #118)',
    custodian: 'Evidence Vault A — Intake Terminal',
    notes:
      'Initial forensic intake and cryptographic seal of synthetic witness statement.',
    prevHash: GENESIS_PREV_HASH,
  };

  const genesisHash = await computeBlockHash(genesisPayload);
  const genesisBlock = {
    ...genesisPayload,
    blockHash: genesisHash,
  };

  const transferPayload = {
    index: 1,
    timestamp: '2026-12-19T09:05:00.000Z',
    eventType: 'CUSTODY_TRANSFER',
    caseId: 'CASE-2026-041',
    exhibitId: 'EXH-001',
    fileName: 'witness_statement_01.txt',
    fileSize,
    fileHash,
    actor: 'Forensic Analyst M. Deshmukh (Badge #204)',
    custodian: 'Digital Forensics Lab — Workstation 03',
    notes:
      'Custody transferred from Intake Terminal to Digital Forensics Lab for verification.',
    prevHash: genesisHash,
  };

  const transferHash = await computeBlockHash(transferPayload);
  const transferBlock = {
    ...transferPayload,
    blockHash: transferHash,
  };

  return [genesisBlock, transferBlock];
}

/**
 * Persist blocks to localStorage safely, handling QuotaExceededError or restricted storage.
 * @param {Array<Record<string, unknown>>} blocks
 * @returns {boolean}
 */
export function saveLedger(blocks) {
  if (!Array.isArray(blocks)) {
    throw new TypeError('saveLedger expects an array of blocks.');
  }
  try {
    localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(blocks));
    return true;
  } catch (err) {
    const isQuota =
      err?.name === 'QuotaExceededError' || err?.code === 22;
    notifyStorageWarning(
      isQuota
        ? 'Storage quota exceeded; changes kept in memory only.'
        : 'Unable to persist ledger to localStorage.'
    );
    return false;
  }
}

/**
 * Reset localStorage ledger to the pre-seeded fictional demo case (CASE-2026-041 / EXH-001).
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function resetDemoData() {
  const seed = await createDemoSeedBlocks();
  saveLedger(seed);
  return seed;
}

/**
 * Parse and validate a serialized localStorage ledger payload.
 * Returns validated block array or null if malformed/invalid schema.
 * @param {string | null} raw
 * @returns {Array<Record<string, unknown>> | null}
 */
export function parseValidatedLedger(raw) {
  if (typeof raw !== 'string' || raw.length === 0) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return isValidLedgerSchema(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Load ledger from localStorage with schema validation, or pre-seed demo data on first visit / corruption.
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function loadLedger() {
  let raw = null;
  try {
    raw = localStorage.getItem(LEDGER_STORAGE_KEY);
  } catch {
    notifyStorageWarning('localStorage access blocked; running in memory.');
    return createDemoSeedBlocks();
  }

  if (!raw) {
    return resetDemoData();
  }

  const valid = parseValidatedLedger(raw);
  if (valid) {
    return valid;
  }

  notifyStorageWarning(
    'Corrupted or invalid vault schema detected in localStorage; restored demo ledger.'
  );
  return resetDemoData();
}

function triggerDownload(content, filename, mimeType) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  try {
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Export the custody ledger as a formatted JSON manifest and trigger download.
 * @param {Array<Record<string, unknown>>} blocks
 * @returns {string}
 */
export function exportLedgerJSON(blocks) {
  const payload = {
    schema: 'evidencechain.ledger.v1',
    exportedAt: new Date().toISOString(),
    blockCount: Array.isArray(blocks) ? blocks.length : 0,
    blocks: Array.isArray(blocks) ? blocks : [],
  };
  const json = JSON.stringify(payload, null, 2);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  triggerDownload(json, `evidencechain-ledger-${stamp}.json`, 'application/json');
  return json;
}

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, \t, \r) and apply RFC-4180 quoting.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export the custody ledger as an RFC-4180 CSV file and trigger download.
 * @param {Array<Record<string, unknown>>} blocks
 * @returns {string}
 */
export function exportLedgerCSV(blocks) {
  const headers = [
    'index',
    'timestamp',
    'eventType',
    'caseId',
    'exhibitId',
    'fileName',
    'fileSize',
    'fileHash',
    'actor',
    'custodian',
    'notes',
    'prevHash',
    'blockHash',
  ];

  const rows = (Array.isArray(blocks) ? blocks : []).map((block) =>
    headers.map((key) => escapeCsvCell(block?.[key])).join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  triggerDownload(csv, `evidencechain-ledger-${stamp}.csv`, 'text/csv;charset=utf-8');
  return csv;
}
