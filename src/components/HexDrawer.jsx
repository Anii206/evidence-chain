import { useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Binary, X } from 'lucide-react';
import { computeShannonEntropy } from '../lib/crypto.js';
import StampBadge from './StampBadge.jsx';

function buildHexRows(bytes, maxBytes = 256) {
  if (!bytes || bytes.length === 0) return [];
  const slice = bytes.slice(0, maxBytes);
  const rows = [];

  for (let offset = 0; offset < slice.length; offset += 16) {
    const rowBytes = slice.slice(offset, offset + 16);
    const hexParts = [];
    let ascii = '';

    for (let i = 0; i < 16; i += 1) {
      if (i < rowBytes.length) {
        const b = rowBytes[i];
        hexParts.push(b.toString(16).padStart(2, '0'));
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
      } else {
        hexParts.push('  ');
        ascii += ' ';
      }
    }

    const hexLeft = hexParts.slice(0, 8).join(' ');
    const hexRight = hexParts.slice(8, 16).join(' ');

    rows.push({
      offset: offset.toString(16).padStart(8, '0'),
      hex: `${hexLeft}  ${hexRight}`,
      ascii,
    });
  }

  return rows;
}

function classifyEntropy(entropy) {
  if (entropy >= 7.2) {
    return { label: 'HIGH ENTROPY (ENCRYPTED / COMPRESSED)', variant: 'transfer' };
  }
  if (entropy >= 4.5) {
    return { label: 'MODERATE ENTROPY (STRUCTURED DATA)', variant: 'verified' };
  }
  return { label: 'LOW ENTROPY (PLAINTEXT / SPARSE)', variant: 'sealed' };
}

export default function HexDrawer({ inspection, onClose }) {
  useEffect(() => {
    if (!inspection) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [inspection, onClose]);

  const entropy = useMemo(() => {
    if (!inspection?.bytes) return 0;
    return computeShannonEntropy(inspection.bytes);
  }, [inspection]);

  const rows = useMemo(() => {
    if (!inspection?.bytes) return [];
    return buildHexRows(inspection.bytes, 256);
  }, [inspection]);

  const entropyMeta = classifyEntropy(entropy);
  const entropyPct = Math.min(100, (entropy / 8) * 100);

  return (
    <AnimatePresence>
      {inspection && (
        <div
          className="drawer-root"
          role="dialog"
          aria-modal="true"
          aria-label="File Hex and Entropy Inspector"
        >
          <motion.div
            className="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />

          <motion.aside
            className="hex-drawer reg-card"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 36,
            }}
          >
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Binary size={14} className="muted" aria-hidden="true" />
                <h2 className="panel-title">HEX &amp; ENTROPY INSPECTOR</h2>
              </div>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 8px' }}
                onClick={onClose}
                aria-label="Close hex inspector"
              >
                <X size={13} />
              </button>
            </div>

            <div className="hex-drawer-body">
              <div className="meta-grid">
                <div className="meta-cell">
                  <div className="meta-label">File Name</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {inspection.name}
                  </div>
                </div>
                <div className="meta-cell">
                  <div className="meta-label">MIME Type</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {inspection.mimeType || 'application/octet-stream'}
                  </div>
                </div>
                <div className="meta-cell">
                  <div className="meta-label">Exact Byte Length</div>
                  <div className="meta-value" style={{ fontSize: '12px' }}>
                    {inspection.bytes.length.toLocaleString()} bytes
                  </div>
                </div>
              </div>

              {/* Shannon Entropy Card */}
              <div className="meta-cell" style={{ display: 'grid', gap: '8px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="meta-label" style={{ marginBottom: 0 }}>
                    Shannon Entropy (0.00 – 8.00 bits/byte)
                  </span>
                  <StampBadge variant={entropyMeta.variant} animateSlam={false}>
                    {entropyMeta.label}
                  </StampBadge>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <span
                    className="mono"
                    style={{ fontSize: '20px', fontWeight: 700 }}
                  >
                    {entropy.toFixed(2)}{' '}
                    <span className="muted" style={{ fontSize: '11px' }}>
                      bits/byte
                    </span>
                  </span>

                  <div
                    className="avalanche-track"
                    style={{ width: '160px', height: '7px' }}
                    aria-hidden="true"
                  >
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${entropyPct}%` }}
                      transition={{ duration: 0.3, ease: 'easeOut' }}
                      style={{
                        height: '100%',
                        backgroundColor:
                          entropy >= 7.2
                            ? 'var(--verdict-transfer)'
                            : 'var(--verdict-verified)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Classic Hex + ASCII Dump (First 256 bytes) */}
              <div className="meta-cell" style={{ display: 'grid', gap: '8px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <span className="meta-label" style={{ marginBottom: 0 }}>
                    Hex + ASCII Dump (First {Math.min(256, inspection.bytes.length)}{' '}
                    of {inspection.bytes.length} bytes)
                  </span>
                  <span className="mono muted" style={{ fontSize: '10px' }}>
                    16 BYTES / ROW
                  </span>
                </div>

                <div className="hex-dump-table" role="region" aria-label="Hexadecimal byte dump">
                  {rows.length === 0 ? (
                    <div className="mono muted" style={{ fontSize: '11px' }}>
                      (0 bytes — empty file)
                    </div>
                  ) : (
                    rows.map((row) => (
                      <div key={row.offset} className="hex-dump-row">
                        <span className="hex-offset">{row.offset}</span>
                        <span className="hex-bytes">{row.hex}</span>
                        <span className="hex-ascii">|{row.ascii}|</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
