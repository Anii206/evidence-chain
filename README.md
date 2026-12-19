# EvidenceChain (`FOR01`)

Tamper-evident digital evidence vault and hash-chained custody ledger built for **DECODEP HackDay 2.0**.

## Core Features
- **Real Client-Side SHA-256 Hashing** via the Web Crypto API (`crypto.subtle`)
- **Tamper-Evident Chain of Custody** (each event links to the previous block's hash)
- **Live Integrity Verification** (`INTACT / VERIFIED` vs `TAMPERED / MISMATCH` with hash diff)
- **Auditable Export** (JSON manifest and CSV custody log)

> **Note:** Simulation prototype using synthetic/fictional data only.
