/**
 * EvidenceChain Web Crypto API SHA-256 primitives & chain verification.
 * All digests are computed directly via crypto.subtle with zero mock hashes.
 */

export const GENESIS_PREV_HASH = '0'.repeat(64);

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
      if (block.prevHash !== GENESIS_PREV_HASH) {
        return {
          valid: false,
          checkedCount: 1,
          brokenIndex: 0,
          reason: 'Genesis block prevHash must equal 64 zeroes.',
        };
      }
    } else if (block.prevHash !== blocks[i - 1].blockHash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenIndex: i,
        reason: `Block #${i} prevHash does not match Block #${i - 1} blockHash.`,
      };
    }

    const expectedHash = await computeBlockHash(block);
    if (typeof block.blockHash !== 'string' || block.blockHash !== expectedHash) {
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
