import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, ChevronRight, Copy, GitFork } from 'lucide-react';
import { buildMerkleTree } from '../lib/crypto.js';
import StampBadge from './StampBadge.jsx';

function shortHash(hash) {
  if (!hash || hash.length < 14) return hash || '—';
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

export default function MerkleTreeCard({ blocks = [], onNotify }) {
  const [isOpen, setIsOpen] = useState(false);
  const [tree, setTree] = useState({ root: null, leafCount: 0, levels: [] });
  const [copiedRoot, setCopiedRoot] = useState(false);

  // Extract unique exhibits (authoritative fileHash per caseId + exhibitId)
  const exhibitLeaves = useMemo(() => {
    const map = new Map();
    for (const block of blocks) {
      const key = `${block.caseId || ''}::${block.exhibitId || ''}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          exhibitId: block.exhibitId,
          caseId: block.caseId,
          fileHash: block.fileHash,
        });
      } else if (
        block.eventType === 'GENESIS_SEAL' &&
        map.get(key).eventType !== 'GENESIS_SEAL'
      ) {
        map.set(key, {
          key,
          exhibitId: block.exhibitId,
          caseId: block.caseId,
          fileHash: block.fileHash,
          eventType: block.eventType,
        });
      }
    }
    return Array.from(map.values());
  }, [blocks]);

  const leafSignature = useMemo(
    () => exhibitLeaves.map((l) => l.fileHash).join('|'),
    [exhibitLeaves]
  );

  useEffect(() => {
    let cancelled = false;
    const hashes = exhibitLeaves.map((l) => l.fileHash);
    buildMerkleTree(hashes).then((result) => {
      if (!cancelled) {
        setTree(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [exhibitLeaves, leafSignature]);

  const handleCopyRoot = async () => {
    if (!tree.root) return;
    try {
      await navigator.clipboard.writeText(tree.root);
      setCopiedRoot(true);
      if (onNotify) onNotify('Case Merkle Root copied to clipboard');
      setTimeout(() => setCopiedRoot(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  // Top-down layout computation for SVG tree
  const treeGeometry = useMemo(() => {
    if (!tree.levels || tree.levels.length === 0) {
      return { width: 640, height: 120, nodes: [], edges: [] };
    }

    const topDown = [...tree.levels].reverse();
    const rowCount = topDown.length;
    const maxCols = Math.max(...topDown.map((lvl) => lvl.length), 1);
    const width = Math.max(640, maxCols * 170);
    const rowHeight = 84;
    const topPad = 26;
    const height = rowCount * rowHeight + 24;

    const coordById = new Map();
    const nodes = [];

    topDown.forEach((level, rowIdx) => {
      const y = topPad + rowIdx * rowHeight;
      const isRoot = rowIdx === 0;
      const isLeaf = rowIdx === rowCount - 1;
      const cols = level.length;

      level.forEach((node, colIdx) => {
        const x = ((colIdx + 0.5) / cols) * width;
        coordById.set(node.id, { x, y });
        const leafIdx = isLeaf ? colIdx : null;
        const leafMeta = leafIdx !== null ? exhibitLeaves[leafIdx] : null;
        nodes.push({
          ...node,
          x,
          y,
          rowIdx,
          isRoot,
          isLeaf,
          label: isRoot
            ? 'MERKLE ROOT'
            : isLeaf && leafMeta
              ? `${leafMeta.exhibitId}`
              : `NODE`,
        });
      });
    });

    const edges = [];
    nodes.forEach((node) => {
      if (node.leftId && coordById.has(node.leftId)) {
        const child = coordById.get(node.leftId);
        edges.push({
          id: `${node.id}->${node.leftId}`,
          from: { x: node.x, y: node.y + 18 },
          to: { x: child.x, y: child.y - 18 },
          rowIdx: node.rowIdx,
        });
      }
      if (
        node.rightId &&
        node.rightId !== node.leftId &&
        coordById.has(node.rightId)
      ) {
        const child = coordById.get(node.rightId);
        edges.push({
          id: `${node.id}->${node.rightId}`,
          from: { x: node.x, y: node.y + 18 },
          to: { x: child.x, y: child.y - 18 },
          rowIdx: node.rowIdx,
        });
      } else if (
        node.rightId &&
        node.rightId === node.leftId &&
        coordById.has(node.rightId)
      ) {
        // Odd leaf self-pairing indicator
        const child = coordById.get(node.rightId);
        edges.push({
          id: `${node.id}->${node.rightId}-dup`,
          from: { x: node.x + 8, y: node.y + 18 },
          to: { x: child.x + 8, y: child.y - 18 },
          rowIdx: node.rowIdx,
          dashed: true,
        });
      }
    });

    return { width, height, nodes, edges };
  }, [tree, exhibitLeaves]);

  return (
    <section className="panel reg-card">
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 9px' }}
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
          >
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <GitFork size={12} />
            <span>Merkle Root Proof</span>
          </button>

          <StampBadge variant="verified" animateSlam={false}>
            {tree.leafCount} LEAF{tree.leafCount === 1 ? '' : 'S'}
          </StampBadge>

          <span className="hash-line" style={{ fontSize: '11.5px' }}>
            <span className="muted">ROOT: </span>
            {tree.root ? shortHash(tree.root) : '—'}
          </span>
        </div>

        <button
          type="button"
          className="btn"
          style={{ padding: '4px 8px', fontSize: '10px' }}
          onClick={handleCopyRoot}
          disabled={!tree.root}
        >
          {copiedRoot ? (
            <>
              <Check size={11} />
              <span>COPIED ROOT</span>
            </>
          ) : (
            <>
              <Copy size={11} />
              <span>COPY ROOT</span>
            </>
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="merkle-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            style={{ overflow: 'hidden' }}
          >
            <div className="panel-body" style={{ display: 'grid', gap: '12px' }}>
              <div className="meta-cell">
                <div className="meta-label">
                  Live Case Merkle Root (SHA-256 Pairwise Aggregation)
                </div>
                <div className="hash-line" style={{ color: 'var(--verdict-verified)' }}>
                  {tree.root || 'No sealed exhibits'}
                </div>
              </div>

              {treeGeometry.nodes.length > 0 && (
                <div className="merkle-scroll">
                  <svg
                    key={leafSignature}
                    viewBox={`0 0 ${treeGeometry.width} ${treeGeometry.height}`}
                    width={treeGeometry.width}
                    height={treeGeometry.height}
                    className="merkle-svg"
                    role="img"
                    aria-label="Case Merkle Tree visualization"
                  >
                    {treeGeometry.edges.map((edge, idx) => {
                      const midY = (edge.from.y + edge.to.y) / 2;
                      const d = `M ${edge.from.x} ${edge.from.y} C ${edge.from.x} ${midY}, ${edge.to.x} ${midY}, ${edge.to.x} ${edge.to.y}`;
                      return (
                        <motion.path
                          key={edge.id}
                          d={d}
                          fill="none"
                          stroke={
                            edge.dashed
                              ? 'var(--border-subtle)'
                              : 'var(--verdict-verified)'
                          }
                          strokeWidth="1.4"
                          strokeDasharray={edge.dashed ? '4 3' : undefined}
                          initial={{ pathLength: 0, opacity: 0 }}
                          animate={{ pathLength: 1, opacity: 0.85 }}
                          transition={{
                            duration: 0.3,
                            delay: Math.min(idx * 0.04, 0.24),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        />
                      );
                    })}

                    {treeGeometry.nodes.map((node, idx) => {
                      const boxW = 146;
                      const boxH = 38;
                      const rx = node.x - boxW / 2;
                      const ry = node.y - boxH / 2;
                      return (
                        <motion.g
                          key={node.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: Math.min(idx * 0.045, 0.26),
                            ease: 'easeOut',
                          }}
                        >
                          <rect
                            x={rx}
                            y={ry}
                            width={boxW}
                            height={boxH}
                            rx="2"
                            fill="var(--bg-panel)"
                            stroke={
                              node.isRoot
                                ? 'var(--verdict-verified)'
                                : 'var(--border-hairline)'
                            }
                            strokeWidth={node.isRoot ? '1.5' : '1'}
                          />
                          <text
                            x={node.x}
                            y={ry + 14}
                            textAnchor="middle"
                            fill={
                              node.isRoot
                                ? 'var(--verdict-verified)'
                                : 'var(--text-muted)'
                            }
                            fontSize="9"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                            letterSpacing="0.08em"
                          >
                            {node.label}
                          </text>
                          <text
                            x={node.x}
                            y={ry + 29}
                            textAnchor="middle"
                            fill="var(--text-primary)"
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {`${node.hash.slice(0, 6)}..${node.hash.slice(-6)}`}
                          </text>
                        </motion.g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
