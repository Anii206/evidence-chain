import { GENESIS_PREV_HASH, computeBlockHash } from './crypto.js';
import { getRoleConfig } from './roles.js';

export const INPUT_LIMITS = {
  caseId: 48,
  exhibitId: 32,
  custodian: 96,
  notes: 500,
  auditor: 96,
};

/**
 * Strip unsafe control characters, trim whitespace, and enforce max length.
 * @param {unknown} value
 * @param {number} maxLength
 * @param {boolean} allowNewlines
 * @returns {string}
 */
export function sanitizeField(value, maxLength, allowNewlines = false) {
  const raw = value === null || value === undefined ? '' : String(value);
  const pattern = allowNewlines
    ? /[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]/g
    : /[\x00-\x1F\x7F]/g;
  const cleaned = raw.replace(pattern, '').trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

/**
 * Enforce RBAC permission inside action handlers (not just UI disabled attributes).
 * @param {string} roleId
 * @param {'canSeal' | 'canTransfer' | 'canLogVerify' | 'canSimulateTamper'} permissionKey
 */
export function assertRolePermission(roleId, permissionKey) {
  const config = getRoleConfig(roleId);
  if (!config[permissionKey]) {
    throw new Error(
      `ROLE RESTRICTED: ${config.label} lacks permission (${permissionKey}).`
    );
  }
}

export function validateIntakeInput({ caseId, exhibitId, custodian, notes }) {
  const cleanCaseId = sanitizeField(caseId, INPUT_LIMITS.caseId);
  const cleanExhibitId = sanitizeField(exhibitId, INPUT_LIMITS.exhibitId);
  const cleanCustodian = sanitizeField(custodian, INPUT_LIMITS.custodian);
  const cleanNotes = sanitizeField(notes, INPUT_LIMITS.notes, true);

  if (!cleanCaseId) {
    return { ok: false, error: 'Case ID is required (e.g., CASE-2026-042).' };
  }
  if (!cleanExhibitId) {
    return { ok: false, error: 'Exhibit Label is required (e.g., EXH-002).' };
  }
  if (!cleanCustodian) {
    return { ok: false, error: 'Custodian Name & Role is required.' };
  }
  if (String(caseId ?? '').trim().length > INPUT_LIMITS.caseId) {
    return {
      ok: false,
      error: `Case ID must not exceed ${INPUT_LIMITS.caseId} characters.`,
    };
  }
  if (String(exhibitId ?? '').trim().length > INPUT_LIMITS.exhibitId) {
    return {
      ok: false,
      error: `Exhibit Label must not exceed ${INPUT_LIMITS.exhibitId} characters.`,
    };
  }
  if (String(custodian ?? '').trim().length > INPUT_LIMITS.custodian) {
    return {
      ok: false,
      error: `Custodian Name & Role must not exceed ${INPUT_LIMITS.custodian} characters.`,
    };
  }
  if (String(notes ?? '').trim().length > INPUT_LIMITS.notes) {
    return {
      ok: false,
      error: `Evidence Notes must not exceed ${INPUT_LIMITS.notes} characters.`,
    };
  }

  return {
    ok: true,
    values: {
      caseId: cleanCaseId,
      exhibitId: cleanExhibitId,
      custodian: cleanCustodian,
      notes: cleanNotes,
    },
    error: null,
  };
}

export function validateTransferInput({ fromCustodian, toCustodian, notes }) {
  const cleanFrom = sanitizeField(fromCustodian, INPUT_LIMITS.custodian);
  const cleanTo = sanitizeField(toCustodian, INPUT_LIMITS.custodian);
  const cleanNotes = sanitizeField(notes, INPUT_LIMITS.notes, true);

  if (!cleanFrom) {
    return { ok: false, error: 'From Custodian is required.' };
  }
  if (!cleanTo) {
    return { ok: false, error: 'To Custodian is required.' };
  }
  if (String(fromCustodian ?? '').trim().length > INPUT_LIMITS.custodian) {
    return {
      ok: false,
      error: `From Custodian must not exceed ${INPUT_LIMITS.custodian} characters.`,
    };
  }
  if (String(toCustodian ?? '').trim().length > INPUT_LIMITS.custodian) {
    return {
      ok: false,
      error: `To Custodian must not exceed ${INPUT_LIMITS.custodian} characters.`,
    };
  }
  if (String(notes ?? '').trim().length > INPUT_LIMITS.notes) {
    return {
      ok: false,
      error: `Transfer Reason / Location must not exceed ${INPUT_LIMITS.notes} characters.`,
    };
  }

  return {
    ok: true,
    values: {
      fromCustodian: cleanFrom,
      toCustodian: cleanTo,
      notes: cleanNotes,
    },
    error: null,
  };
}

export async function buildGenesisSealBlock({
  blocks,
  roleId,
  fileMeta,
  input,
}) {
  assertRolePermission(roleId, 'canSeal');

  if (!fileMeta?.hash) {
    throw new Error(
      'Select or drop an evidence file to compute its SHA-256 fingerprint.'
    );
  }

  const check = validateIntakeInput(input);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const prevHash =
    blocks.length > 0
      ? blocks[blocks.length - 1].blockHash
      : GENESIS_PREV_HASH;

  const payload = {
    index: blocks.length,
    timestamp: new Date().toISOString(),
    eventType: 'GENESIS_SEAL',
    caseId: check.values.caseId,
    exhibitId: check.values.exhibitId,
    fileName: fileMeta.name,
    fileSize: fileMeta.size,
    mimeType: fileMeta.mimeType || 'application/octet-stream',
    fileHash: fileMeta.hash,
    actor: check.values.custodian,
    custodian: check.values.custodian,
    notes: check.values.notes,
    prevHash,
  };

  const blockHash = await computeBlockHash(payload);
  const newBlock = { ...payload, blockHash };
  return { newBlock, nextBlocks: [...blocks, newBlock] };
}

export async function buildCustodyTransferBlock({
  blocks,
  roleId,
  exhibit,
  input,
}) {
  assertRolePermission(roleId, 'canTransfer');

  if (!exhibit?.exhibitId) {
    throw new Error('Select a sealed exhibit to transfer.');
  }

  const check = validateTransferInput(input);
  if (!check.ok) {
    throw new Error(check.error);
  }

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
    fromCustodian: check.values.fromCustodian,
    toCustodian: check.values.toCustodian,
    actor: check.values.toCustodian,
    custodian: check.values.toCustodian,
    notes:
      check.values.notes ||
      `Custody transferred from ${check.values.fromCustodian} to ${check.values.toCustodian}.`,
    prevHash,
  };

  const blockHash = await computeBlockHash(payload);
  const newBlock = { ...payload, blockHash };
  return { newBlock, nextBlocks: [...blocks, newBlock] };
}

export async function buildVerificationBlock({
  blocks,
  roleId,
  selectedExhibit,
  candidateMeta,
  comparison,
  auditorName,
}) {
  assertRolePermission(roleId, 'canLogVerify');

  if (!selectedExhibit || !candidateMeta || !comparison) {
    throw new Error('Target exhibit and candidate artifact hash are required.');
  }

  const cleanAuditor =
    sanitizeField(auditorName, INPUT_LIMITS.auditor) ||
    'Independent Verification Terminal';

  const eventType = comparison.isMatch
    ? 'VERIFICATION_PASS'
    : 'VERIFICATION_FAIL';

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
    actor: cleanAuditor,
    custodian: cleanAuditor,
    notes: comparison.isMatch
      ? `Integrity check PASSED for ${selectedExhibit.exhibitId} (${candidateMeta.name}); SHA-256 matches sealed record.`
      : `Integrity check FAILED for ${selectedExhibit.exhibitId} (${candidateMeta.name}); ${comparison.mismatchCount}/64 hex chars mismatched, ${comparison.avalanchePct}% bit avalanche (${comparison.sizeDeltaText}).`,
    prevHash,
  };

  const blockHash = await computeBlockHash(payload);
  const newBlock = { ...payload, blockHash };
  return { newBlock, nextBlocks: [...blocks, newBlock] };
}

export function applySimulatedTamper(blocks, roleId) {
  assertRolePermission(roleId, 'canSimulateTamper');
  if (!Array.isArray(blocks) || blocks.length === 0) {
    throw new Error('Cannot simulate tamper on an empty ledger.');
  }
  const targetIdx = 0;
  return blocks.map((block, idx) => {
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
}

/**
 * Extract unique exhibits keyed by caseId::exhibitId, preferring GENESIS_SEAL
 * as the authoritative sealed artifact record while tracking latestCustodian.
 * @param {Array<Record<string, unknown>>} blocks
 */
export function getUniqueExhibits(blocks = []) {
  const map = new Map();
  for (const block of Array.isArray(blocks) ? blocks : []) {
    const key = `${block.caseId || ''}::${block.exhibitId || ''}`;
    const latestCustodian =
      block.toCustodian || block.custodian || block.actor || '';
    const existing = map.get(key);

    if (!existing) {
      map.set(key, { key, ...block, latestCustodian });
    } else if (
      block.eventType === 'GENESIS_SEAL' &&
      existing.eventType !== 'GENESIS_SEAL'
    ) {
      map.set(key, { key, ...block, latestCustodian });
    } else {
      map.set(key, { ...existing, latestCustodian });
    }
  }
  return Array.from(map.values());
}
