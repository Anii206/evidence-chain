# EvidenceChain (`FOR01`)

**Tamper-Evident Digital Evidence Vault & Cryptographic Custody Ledger**  
Built for **DECODEP HackDay 2.0** · **Live Demo URL:** [https://evidence-chain-psi.vercel.app/](https://evidence-chain-psi.vercel.app/)

> **Synthetic Data Disclaimer:** Simulation prototype using synthetic/fictional demo cases, badges, and sample artifacts only (`CASE-2026-041` / `EXH-001`). No real PII, case records, or server storage are used.

---

## 30-Second Judge Walkthrough

1. **Intake & Seal (`01 / INTAKE` or press `1`):**  
   Click **`+ Load Sample: server_access_excerpt.csv`** (or drop any file), click **Inspect Bytes** to view its Shannon entropy & 256-byte Hex/ASCII dump, then click **Seal Exhibit to Vault** to append a real `GENESIS_SEAL` block.
2. **Verify 1-Byte Tamper Avalanche (`02 / VERIFY` or press `2`):**  
   Click **`Test Tampered File (1 Byte Altered)`** to flip 1 byte in memory and run live Web Crypto `SHA-256`—observing the ~50% bit-flip avalanche, crimson nibble diff chunks, and **`TAMPERED / MISMATCH`** verdict.
3. **Merkle Root & Chain-Tamper Detection (`03 / LEDGER` or press `3`):**  
   Expand **Merkle Root Proof** to inspect the live Case Merkle Tree, click **Simulate Tamper** to mutate Block `#0` without updating its `blockHash`, then click **Verify Full Ledger** (or press `V`) to watch the sequential chain scan halt at Block `#0` in crimson.

*(Tip: Click **`[ SPEC / BRIEF ]`** in the header or press **`Ctrl+K`** anytime for quick commands, role switching, and hash search.)*

---

## Interface Preview

### 01 / Crypto Intake & Live SHA-256 Fingerprinting
![Crypto Intake](docs/intake.png)

### 02 / 1-Byte Tamper Avalanche & Hex Diff Inspector
![Tamper Verification](docs/verify.png)

### 03 / Merkle Root Proof, Chain Map & Custody Ledger
![Immutable Custody Ledger](docs/ledger.png)

---

## How It Meets All 6 Evaluation Criteria

| Evaluation Criterion | Concrete Implementation in This Repository |
| :--- | :--- |
| **1. Problem Understanding** | Addresses silent evidence tampering and broken handoff trails via immutable `GENESIS_SEAL` → `CUSTODY_TRANSFER` → `VERIFICATION_PASS/FAIL` blocks (`src/lib/store.js`, `src/components/LedgerPanel.jsx`). |
| **2. Innovation** | Zero-upload browser vault combining canonical JSON block chaining, live **Case Merkle Tree** SVG proofs (`src/lib/crypto.js`, `src/components/MerkleTreeCard.jsx`), Shannon Entropy + Hex Inspector (`src/components/HexDrawer.jsx`), and 1-byte avalanche telemetry (`src/components/VerifyPanel.jsx`). |
| **3. Technical Implementation** | Real `crypto.subtle` SHA-256 digests (`sha256File`, `sha256String`), deterministic `canonicalize()`, `timingSafeEqualHex()`, strict CSP (`index.html`), CSV formula-injection neutralization, race-condition/50 MB guards, `ErrorBoundary`, and 9 passing Vitest tests (`src/lib/crypto.test.js`). |
| **4. UI / UX** | High-contrast pure-black (`#000000`) forensic workstation aesthetic with `JetBrains Mono` tabular numerals, rubber-stamp spring animations (`src/components/StampBadge.jsx`), `layoutId` tab/role glides, `Ctrl+K` Command Palette, 1-click sample loaders, and sequential chain-scan highlights. |
| **5. Real-World Impact** | Modeled on **ISO/IEC 27037** evidence handling & **BSA Section 63** certification principles with simulated RBAC (`FIELD OFFICER`, `LAB ANALYST`, `COURT AUDITOR`), JSON/CSV audit exports, and `@media print` **Chain-of-Custody Certificates** (`src/components/PrintableCertificate.jsx`). |
| **6. Business Potential & Scalability** | Stateless client-side cryptographic core designed to plug directly into B2B/B2G **WORM cloud storage** (S3 Object Lock), **RFC 3161** trusted timestamping, and **WebAuthn/FIDO2** hardware-key custodian signatures (`[ SPEC / BRIEF ]` modal). |

---

## Technical Architecture

```text
+----------------+     +----------------------+     +--------------------+
| Raw File Bytes | --> | Web Crypto SHA-256   | --> | Hash-Chained Block |
| (<= 50 MB)     |     | (crypto.subtle)      |     | canonicalize(JSON) |
+----------------+     +----------------------+     +--------------------+
                                                              |
                                                              v
+----------------------------------------+     +--------------------------+
| Printable Custody Certificate (PDF)    | <-- | Case Merkle Tree Root    |
| & Sanitized JSON / CSV Audit Exports   |     | Pairwise SHA-256 Tree    |
+----------------------------------------+     +--------------------------+
```

---

## Security & Testing

- **Strict Content Security Policy (`index.html`):** Blocks `unsafe-eval`, `<object>` embeds, and external `connect-src` exfiltration; zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval` usage.
- **Constant-Time Digest Comparison:** `timingSafeEqualHex()` validates `prevHash` and `blockHash` across `verifyChain()` and candidate checks.
- **CSV Formula Injection Neutralization:** `escapeCsvCell()` prefixes `=`, `+`, `-`, `@`, `\t`, and `\r` payloads with `'` and applies RFC-4180 escaping.
- **Resilience:** React `ErrorBoundary` recovery screen (`Reload Vault` / `Reset Demo Data`), `try/catch` schema-validated `localStorage` persistence, and monotonic request ID guards against async file-drop races.

### Commands

```bash
npm install
npm test
npm run dev
npm run build
```
