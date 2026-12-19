/**
 * EvidenceChain Web Crypto API SHA-256 primitives & chain verification.
 * All digests are computed directly via crypto.subtle with zero mock hashes.
 */

export const GENESIS_PREV_HASH = '0'.repeat(64);
export const MAX_EVIDENCE_FILE_BYTES = 50 * 1024 * 1024; // 50 MB guard

/**
 * Constant-time hex string comparison (case-insensitive) to avoid timing leaks.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  const maxLen = Math.max(left.length, right.length);
  if (maxLen === 0) {
    return false;
  }

  let diff = left.length ^ right.length;
  for (let i = 0; i < maxLen; i += 1) {
    const ca = i < left.length ? left.charCodeAt(i) : 0;
    const cb = i < right.length ? right.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function getSubtleCrypto() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'Web Crypto API (crypto.subtle) is unavailable. Run over HTTPS or localhost.'
    );
  }
  return subtle;
}

function bufferToHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function sha256Bytes(bytes) {
  const subtle = getSubtleCrypto();
  const digest = await subtle.digest('SHA-256', bytes);
  return bufferToHex(digest);
}

/**
 * Compute the 64-character lowercase SHA-256 hex digest of a File or Blob.
 * @param {Blob} file
 * @returns {Promise<string>}
 */
export async function sha256File(file) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new TypeError('sha256File requires a valid File or Blob instance.');
  }
  const buffer = await file.arrayBuffer();
  return sha256Bytes(buffer);
}

/**
 * Compute the 64-character lowercase SHA-256 hex digest of a UTF-8 string.
 * @param {string} str
 * @returns {Promise<string>}
 */
export async function sha256String(str) {
  const encoded = new TextEncoder().encode(String(str));
  return sha256Bytes(encoded);
}

/**
 * Deterministic sorted-key JSON serialization for canonical hashing.
 * Matches JSON.stringify behavior for primitives, arrays, and undefined skipping.
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalize(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => {
      if (
        item === undefined ||
        typeof item === 'function' ||
        typeof item === 'symbol'
      ) {
        return 'null';
      }
      return canonicalize(item);
    });
    return `[${items.join(',')}]`;
  }

  if (typeof value.toJSON === 'function') {
    return canonicalize(value.toJSON());
  }

  const keys = Object.keys(value).sort();
  const entries = [];
  for (const key of keys) {
    const prop = value[key];
    if (
      prop === undefined ||
      typeof prop === 'function' ||
      typeof prop === 'symbol'
    ) {
      continue;
    }
    entries.push(`${JSON.stringify(key)}:${canonicalize(prop)}`);
  }
  return `{${entries.join(',')}}`;
}

/**
 * Compute the SHA-256 blockHash over a block's canonical payload excluding blockHash.
 * @param {Record<string, unknown>} block
 * @returns {Promise<string>}
 */
export async function computeBlockHash(block) {
  if (!block || typeof block !== 'object') {
    throw new TypeError('computeBlockHash requires a block object.');
  }
  const { blockHash: _excluded, ...payload } = block;
  return sha256String(canonicalize(payload));
}

/**
 * Verify an entire custody ledger from genesis to head.
 * Recomputes every blockHash and validates prevHash linkage.
 * @param {Array<Record<string, unknown>>} blocks
 * @returns {Promise<{ valid: boolean, checkedCount: number, brokenIndex: number | null, reason: string | null }>}
 */
export async function verifyChain(blocks) {
  if (!Array.isArray(blocks)) {
    return {
      valid: false,
      checkedCount: 0,
      brokenIndex: 0,
      reason: 'Ledger payload is not an array.',
    };
  }

  if (blocks.length === 0) {
    return {
      valid: true,
      checkedCount: 0,
      brokenIndex: null,
      reason: null,
    };
  }

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (!block || typeof block !== 'object') {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenIndex: i,
        reason: `Block #${i} is malformed or missing.`,
      };
    }

    if (i === 0) {
      if (!timingSafeEqualHex(block.prevHash, GENESIS_PREV_HASH)) {
        return {
          valid: false,
          checkedCount: 1,
          brokenIndex: 0,
          reason: 'Genesis block prevHash must equal 64 zeroes.',
        };
      }
    } else if (!timingSafeEqualHex(block.prevHash, blocks[i - 1].blockHash)) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenIndex: i,
        reason: `Block #${i} prevHash does not match Block #${i - 1} blockHash.`,
      };
    }

    const expectedHash = await computeBlockHash(block);
    if (
      typeof block.blockHash !== 'string' ||
      !timingSafeEqualHex(block.blockHash, expectedHash)
    ) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenIndex: i,
        reason: `Block #${i} blockHash mismatch (payload integrity failure).`,
      };
    }
  }

  return {
    valid: true,
    checkedCount: blocks.length,
    brokenIndex: null,
    reason: null,
  };
}

/**
 * Build a SHA-256 Merkle tree from an array of hex digests.
 * Odd nodes at any level > 1 are paired with a duplicate of themselves.
 * @param {string[]} hashes
 * @returns {Promise<{ root: string | null, leafCount: number, levels: Array<Array<{ id: string, hash: string, leftId: string | null, rightId: string | null }>> }>}
 */
export async function buildMerkleTree(hashes) {
  const validHashes = (Array.isArray(hashes) ? hashes : []).filter(
    (h) => typeof h === 'string' && h.length > 0
  );

  if (validHashes.length === 0) {
    return { root: null, leafCount: 0, levels: [] };
  }

  let currentLevel = validHashes.map((hash, idx) => ({
    id: `L0-N${idx}`,
    hash,
    leftId: null,
    rightId: null,
  }));

  const levels = [currentLevel];
  let levelIdx = 1;

  while (currentLevel.length > 1) {
    const nextLevel = [];
    for (let i = 0; i < currentLevel.length; i += 2) {
      const left = currentLevel[i];
      const right = currentLevel[i + 1] ?? currentLevel[i];
      const combinedHash = await sha256String(`${left.hash}${right.hash}`);
      nextLevel.push({
        id: `L${levelIdx}-N${nextLevel.length}`,
        hash: combinedHash,
        leftId: left.id,
        rightId: right.id,
      });
    }
    levels.push(nextLevel);
    currentLevel = nextLevel;
    levelIdx += 1;
  }

  return {
    root: currentLevel[0]?.hash ?? null,
    leafCount: validHashes.length,
    levels,
  };
}

/**
 * Compute Shannon entropy (0.00 - 8.00 bits/byte) for a raw byte array.
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function computeShannonEntropy(bytes) {
  if (!bytes || bytes.length === 0) return 0;
  const freq = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i += 1) {
    freq[bytes[i]] += 1;
  }
  let entropy = 0;
  const total = bytes.length;
  for (let i = 0; i < 256; i += 1) {
    const count = freq[i];
    if (count === 0) continue;
    const p = count / total;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}
