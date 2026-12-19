import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Command,
  CornerDownLeft,
  Download,
  FileSpreadsheet,
  Moon,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { ROLES, getRoleConfig } from '../lib/roles.js';

export default function CommandPalette({
  isOpen,
  onClose,
  blocks = [],
  roleId,
  onSelectRole,
  theme = 'dark',
  onToggleTheme,
  onNavigateTab,
  onVerifyFullLedger,
  onExportJSON,
  onExportCSV,
  onPrintCertificate,
  onSimulateTamper,
  onResetDemo,
  onJumpToBlock,
}) {
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const roleConfig = getRoleConfig(roleId);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIdx(0);
      return;
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [isOpen]);

  const items = useMemo(() => {
    const actions = [
      {
        id: 'act-verify-chain',
        group: 'ACTIONS',
        title: 'Verify Full Ledger',
        subtitle: 'Walk genesis to head and validate SHA-256 chain linkage',
        Icon: ShieldCheck,
        run: () => onVerifyFullLedger(),
      },
      {
        id: 'act-tab-intake',
        group: 'NAVIGATION',
        title: 'Go to 01 / INTAKE',
        subtitle: 'Intake & cryptographically seal new evidence',
        Icon: Command,
        run: () => onNavigateTab('intake'),
      },
      {
        id: 'act-tab-verify',
        group: 'NAVIGATION',
        title: 'Go to 02 / VERIFY',
        subtitle: 'Verify candidate artifacts and inspect hash avalanche',
        Icon: Command,
        run: () => onNavigateTab('verify'),
      },
      {
        id: 'act-tab-ledger',
        group: 'NAVIGATION',
        title: 'Go to 03 / LEDGER',
        subtitle: 'Inspect timeline, Merkle proof, and log transfers',
        Icon: Command,
        run: () => onNavigateTab('ledger'),
      },
      ...ROLES.map((r) => ({
        id: `role-${r.id}`,
        group: 'ROLE SWITCH',
        title: `Switch Role: ${r.label}`,
        subtitle: r.shortDesc,
        Icon: UserCheck,
        run: () => onSelectRole(r.id),
      })),
      {
        id: 'act-toggle-theme',
        group: 'THEME',
        title:
          theme === 'dark'
            ? 'Switch to Soft Warm Stone Theme'
            : 'Switch to Matte Graphite Theme',
        subtitle: 'Toggle balanced Matte Graphite vs low-glare Warm Stone',
        Icon: theme === 'light' ? Moon : Sun,
        run: () => onToggleTheme && onToggleTheme(),
      },
      {
        id: 'act-export-json',
        group: 'EXPORTS',
        title: 'Export JSON Manifest',
        subtitle: 'Download signed-schema JSON custody manifest',
        Icon: Download,
        run: () => onExportJSON(),
      },
      {
        id: 'act-export-csv',
        group: 'EXPORTS',
        title: 'Export CSV Log',
        subtitle: 'Download RFC-4180 CSV custody audit table',
        Icon: FileSpreadsheet,
        run: () => onExportCSV(),
      },
      {
        id: 'act-print',
        group: 'EXPORTS',
        title: 'Print / Save PDF Certificate',
        subtitle: 'Open clean Chain-of-Custody print view',
        Icon: Printer,
        run: () => onPrintCertificate(),
      },
      {
        id: 'act-tamper',
        group: 'SIMULATION',
        title: 'Simulate Tamper',
        subtitle: roleConfig.canSimulateTamper
          ? 'Mutate Block #0 payload without recomputing blockHash'
          : 'Restricted in COURT AUDITOR read-only mode',
        disabled: !roleConfig.canSimulateTamper,
        Icon: ShieldAlert,
        run: () => {
          if (roleConfig.canSimulateTamper) onSimulateTamper();
        },
      },
      {
        id: 'act-reset',
        group: 'SIMULATION',
        title: 'Reset Demo Data',
        subtitle: 'Restore pre-seeded CASE-2026-041 / EXH-001 vault',
        Icon: RotateCcw,
        run: () => onResetDemo(),
      },
    ];

    const blockResults = blocks.map((b) => ({
      id: `blk-${b.index}-${b.blockHash}`,
      group: 'LEDGER BLOCKS',
      title: `#${b.index} ${b.eventType} — ${b.caseId} / ${b.exhibitId}`,
      subtitle: `${b.fileName} • block:${b.blockHash.slice(0, 14)}… • file:${b.fileHash.slice(0, 14)}…`,
      searchBlob: [
        `#${b.index}`,
        b.caseId,
        b.exhibitId,
        b.fileName,
        b.eventType,
        b.fileHash,
        b.blockHash,
        b.prevHash,
        b.custodian,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      Icon: Search,
      run: () => onJumpToBlock(b.index),
    }));

    const all = [...blockResults, ...actions];
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 8).concat(blockResults.slice(0, 4));

    return all.filter((item) => {
      const text = (
        item.searchBlob || `${item.group} ${item.title} ${item.subtitle}`
      ).toLowerCase();
      return text.includes(q);
    });
  }, [
    blocks,
    query,
    roleConfig.canSimulateTamper,
    theme,
    onToggleTheme,
    onExportCSV,
    onExportJSON,
    onJumpToBlock,
    onNavigateTab,
    onPrintCertificate,
    onResetDemo,
    onSelectRole,
    onSimulateTamper,
    onVerifyFullLedger,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, isOpen]);

  const executeItem = (item) => {
    if (!item || item.disabled) return;
    item.run();
    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) =>
        items.length ? (i - 1 + items.length) % items.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(items[activeIdx]);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="palette-root"
          role="dialog"
          aria-modal="true"
          aria-label="Forensic Command Palette"
        >
          <motion.div
            className="palette-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
          />

          <motion.div
            className="palette-modal reg-card"
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onKeyDown={handleKeyDown}
          >
            <div className="palette-search-row">
              <Search size={14} className="muted" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                className="palette-input"
                placeholder="Search Case ID, Exhibit ID, SHA-256 snippet, or command..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Command palette search"
              />
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 7px' }}
                onClick={onClose}
                aria-label="Close command palette"
              >
                <X size={12} />
              </button>
            </div>

            <div className="palette-list" role="listbox">
              {items.length === 0 ? (
                <div className="mono muted" style={{ padding: '18px', fontSize: '12px' }}>
                  No matching blocks or commands.
                </div>
              ) : (
                items.map((item, idx) => {
                  const Icon = item.Icon;
                  const isActive = idx === activeIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      disabled={item.disabled}
                      className={`palette-item ${
                        isActive ? 'palette-item--active' : ''
                      }`}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => executeItem(item)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <Icon size={14} className="muted" style={{ flexShrink: 0 }} />
                        <div style={{ textAlign: 'left', minWidth: 0 }}>
                          <div className="palette-item-title">{item.title}</div>
                          <div className="palette-item-sub">{item.subtitle}</div>
                        </div>
                      </div>
                      <span className="palette-item-group">{item.group}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="palette-footer">
              <span>
                <CornerDownLeft size={10} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                ENTER TO RUN
              </span>
              <span>↑↓ NAVIGATE • ESC CLOSE</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
