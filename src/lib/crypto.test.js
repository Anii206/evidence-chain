import { describe, expect, it } from 'vitest';
import {
  GENESIS_PREV_HASH,
  buildMerkleTree,
  canonicalize,
  computeBlockHash,
  computeShannonEntropy,
  sha256String,
  timingSafeEqualHex,
  verifyChain,
} from './crypto.js';
import {
  LEDGER_STORAGE_KEY,
  escapeCsvCell,
  exportLedgerCSV,
  loadLedger,
  saveLedger,
  setStorageWarningHandler,
} from './store.js';

async function makeSignedBlock(fields) {
  const blockHash = await computeBlockHash(fields);
  return { ...fields, blockHash };
}

describe('EvidenceChain Cryptographic Engine', () => {
  it('matches the NIST SHA-256 test vector for "abc"', async () => {
    const digest = await sha256String('abc');
    expect(digest).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('produces deterministic canonicalize() output regardless of key order', () => {
    const objA = {
      z: 1,
      a: { d: true, b: [3, 2, 1], c: 'ok' },
      omit: undefined,
    };
    const objB = {
      a: { c: 'ok', b: [3, 2, 1], d: true },
      z: 1,
    };
    expect(canonicalize(objA)).toBe(canonicalize(objB));
    expect(canonicalize(objA)).toBe('{"a":{"b":[3,2,1],"c":"ok","d":true},"z":1}');
  });

  it('performs constant-time hex comparison in timingSafeEqualHex()', () => {
    const h =
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    expect(timingSafeEqualHex(h, h.toUpperCase())).toBe(true);
    expect(timingSafeEqualHex(h, `${h.slice(0, 63)}0`)).toBe(false);
    expect(timingSafeEqualHex(h, 'short')).toBe(false);
    expect(timingSafeEqualHex('', '')).toBe(false);
  });

  it('verifyChain() returns valid: true on an intact multi-block chain', async () => {
    const fileHash = await sha256String('evidence-payload');
    const b0 = await makeSignedBlock({
      index: 0,
      timestamp: '2026-12-19T08:00:00.000Z',
      eventType: 'GENESIS_SEAL',
      caseId: 'CASE-01',
      exhibitId: 'EXH-001',
      fileName: 'a.txt',
      fileSize: 16,
      fileHash,
      prevHash: GENESIS_PREV_HASH,
    });
    const b1 = await makeSignedBlock({
      index: 1,
      timestamp: '2026-12-19T08:10:00.000Z',
      eventType: 'CUSTODY_TRANSFER',
      caseId: 'CASE-01',
      exhibitId: 'EXH-001',
      fileName: 'a.txt',
      fileSize: 16,
      fileHash,
      prevHash: b0.blockHash,
    });
    const b2 = await makeSignedBlock({
      index: 2,
      timestamp: '2026-12-19T08:20:00.000Z',
      eventType: 'VERIFICATION_PASS',
      caseId: 'CASE-01',
      exhibitId: 'EXH-001',
      fileName: 'a.txt',
      fileSize: 16,
      fileHash,
      prevHash: b1.blockHash,
    });

    const result = await verifyChain([b0, b1, b2]);
    expect(result).toEqual({
      valid: true,
      checkedCount: 3,
      brokenIndex: null,
      reason: null,
    });
  });

  it('verifyChain() catches a mutated field in block #0 or #1 and reports exact brokenIndex', async () => {
    const fileHash = await sha256String('evidence-payload');
    const b0 = await makeSignedBlock({
      index: 0,
      timestamp: '2026-12-19T08:00:00.000Z',
      eventType: 'GENESIS_SEAL',
      caseId: 'CASE-01',
      exhibitId: 'EXH-001',
      fileName: 'a.txt',
      fileSize: 16,
      fileHash,
      prevHash: GENESIS_PREV_HASH,
    });
    const b1 = await makeSignedBlock({
      index: 1,
      timestamp: '2026-12-19T08:10:00.000Z',
      eventType: 'CUSTODY_TRANSFER',
      caseId: 'CASE-01',
      exhibitId: 'EXH-001',
      fileName: 'a.txt',
      fileSize: 16,
      fileHash,
      prevHash: b0.blockHash,
    });

    const tampered0 = await verifyChain([
      { ...b0, caseId: 'CASE-99' },
      b1,
    ]);
    expect(tampered0.valid).toBe(false);
    expect(tampered0.brokenIndex).toBe(0);

    const tampered1 = await verifyChain([
      b0,
      { ...b1, eventType: 'TAMPERED_EVENT' },
    ]);
    expect(tampered1.valid).toBe(false);
    expect(tampered1.brokenIndex).toBe(1);
  });

  it('buildMerkleTree() computes deterministic roots and changes when any leaf changes', async () => {
    const h1 = await sha256String('leaf-1');
    const h2 = await sha256String('leaf-2');
    const h3 = await sha256String('leaf-3');
    const h3Alt = await sha256String('leaf-3-altered');

    const treeA = await buildMerkleTree([h1, h2, h3]);
    const treeB = await buildMerkleTree([h1, h2, h3]);
    const treeC = await buildMerkleTree([h1, h2, h3Alt]);

    expect(treeA.root).toHaveLength(64);
    expect(treeA.root).toBe(treeB.root);
    expect(treeA.root).not.toBe(treeC.root);
    expect(treeA.levels).toHaveLength(3);
  });

  it('computes accurate Shannon entropy bounds', () => {
    const constant = new Uint8Array(64).fill(65);
    const uniform = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) uniform[i] = i;

    expect(computeShannonEntropy(constant)).toBe(0);
    expect(computeShannonEntropy(uniform)).toBeCloseTo(8.0, 5);
  });
});

describe('Ledger Store Security & CSV Hardening', () => {
  it('neutralizes CSV formula injection payloads (=, +, -, @, tab, cr)', () => {
    expect(escapeCsvCell('=CMD|" /C calc"!A0')).toBe(
      '"\'=CMD|"" /C calc""!A0"'
    );
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell('@SUM(1+1)*cmd')).toBe("'@SUM(1+1)*cmd");

    const csv = exportLedgerCSV([
      {
        index: 0,
        timestamp: '2026-12-19T08:00:00.000Z',
        eventType: 'GENESIS_SEAL',
        caseId: '=HYPERLINK("http://evil.example","CLICK")',
        exhibitId: 'EXH-001',
        fileName: 'statement.txt',
        fileSize: 10,
        fileHash: 'a'.repeat(64),
        actor: '+evil_actor',
        custodian: '@vault',
        notes: '-dangerous note',
        prevHash: GENESIS_PREV_HASH,
        blockHash: 'b'.repeat(64),
      },
    ]);

    const dataRow = csv.split('\n')[1];
    expect(dataRow).toContain('"\'=HYPERLINK(""http://evil.example"",""CLICK"")"');
    expect(dataRow).toContain("'+evil_actor");
    expect(dataRow).toContain("'@vault");
    expect(dataRow).toContain("'-dangerous note");
  });

  it('recovers gracefully with warning when localStorage is corrupted or quota exceeded', async () => {
    const storeMap = new Map();
    let throwQuota = false;
    globalThis.localStorage = {
      getItem: (k) => storeMap.get(k) ?? null,
      setItem: (k, v) => {
        if (throwQuota) {
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        }
        storeMap.set(k, String(v));
      },
    };

    const warnings = [];
    setStorageWarningHandler((msg) => warnings.push(msg));

    // Corrupted JSON in localStorage
    storeMap.set(LEDGER_STORAGE_KEY, '{corrupted_json');
    const recovered = await loadLedger();
    expect(recovered).toHaveLength(2);
    expect(warnings.length).toBeGreaterThanOrEqual(1);

    // QuotaExceededError on save
    throwQuota = true;
    const saved = saveLedger(recovered);
    expect(saved).toBe(false);
    expect(warnings.some((w) => w.toLowerCase().includes('quota'))).toBe(true);

    setStorageWarningHandler(null);
  });
});
