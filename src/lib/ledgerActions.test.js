import { describe, expect, it } from 'vitest';
import { sha256String, verifyChain } from './crypto.js';
import {
  INPUT_LIMITS,
  applySimulatedTamper,
  buildCustodyTransferBlock,
  buildGenesisSealBlock,
  buildVerificationBlock,
  validateIntakeInput,
  validateTransferInput,
} from './ledgerActions.js';
import { parseValidatedLedger } from './store.js';

describe('Handler-Level RBAC & Input Validation Lockdown', () => {
  it('blocks COURT AUDITOR and LAB ANALYST from sealing exhibits at handler level', async () => {
    const fileMeta = {
      name: 'sample.txt',
      size: 12,
      mimeType: 'text/plain',
      hash: await sha256String('sample-bytes'),
    };
    const input = {
      caseId: 'CASE-2026-100',
      exhibitId: 'EXH-010',
      custodian: 'Officer X',
      notes: 'Intake note',
    };

    await expect(
      buildGenesisSealBlock({
        blocks: [],
        roleId: 'court_auditor',
        fileMeta,
        input,
      })
    ).rejects.toThrow(/ROLE RESTRICTED/);

    await expect(
      buildGenesisSealBlock({
        blocks: [],
        roleId: 'lab_analyst',
        fileMeta,
        input,
      })
    ).rejects.toThrow(/ROLE RESTRICTED/);
  });

  it('blocks COURT AUDITOR from transfers, verification logging, and tamper simulation', async () => {
    const fileMeta = {
      name: 'sample.txt',
      size: 12,
      mimeType: 'text/plain',
      hash: await sha256String('sample-bytes'),
    };

    const { nextBlocks } = await buildGenesisSealBlock({
      blocks: [],
      roleId: 'field_officer',
      fileMeta,
      input: {
        caseId: 'CASE-2026-100',
        exhibitId: 'EXH-010',
        custodian: 'Officer X',
        notes: 'Initial seal',
      },
    });

    await expect(
      buildCustodyTransferBlock({
        blocks: nextBlocks,
        roleId: 'court_auditor',
        exhibit: nextBlocks[0],
        input: {
          fromCustodian: 'Officer X',
          toCustodian: 'Lab Y',
          notes: 'Handover',
        },
      })
    ).rejects.toThrow(/ROLE RESTRICTED/);

    await expect(
      buildVerificationBlock({
        blocks: nextBlocks,
        roleId: 'court_auditor',
        selectedExhibit: nextBlocks[0],
        candidateMeta: fileMeta,
        comparison: {
          isMatch: true,
          sizeDeltaBytes: 0,
          mismatchCount: 0,
          avalanchePct: '0.0',
          sizeDeltaText: '0 bytes',
        },
        auditorName: 'Judge',
      })
    ).rejects.toThrow(/ROLE RESTRICTED/);

    expect(() => applySimulatedTamper(nextBlocks, 'court_auditor')).toThrow(
      /ROLE RESTRICTED/
    );
  });

  it('rejects whitespace-only inputs and enforces strict max lengths', () => {
    const wsIntake = validateIntakeInput({
      caseId: '   ',
      exhibitId: 'EXH-001',
      custodian: 'Det. A',
      notes: '',
    });
    expect(wsIntake.ok).toBe(false);

    const wsTransfer = validateTransferInput({
      fromCustodian: 'Vault A',
      toCustodian: '\t \n',
      notes: '',
    });
    expect(wsTransfer.ok).toBe(false);

    const overCaseId = validateIntakeInput({
      caseId: 'C'.repeat(INPUT_LIMITS.caseId + 1),
      exhibitId: 'EXH-001',
      custodian: 'Det. A',
      notes: '',
    });
    expect(overCaseId.ok).toBe(false);

    const clean = validateIntakeInput({
      caseId: '  CASE-01\x00  ',
      exhibitId: ' EXH-001 ',
      custodian: ' Det. A ',
      notes: '  ok  ',
    });
    expect(clean.ok).toBe(true);
    expect(clean.values).toEqual({
      caseId: 'CASE-01',
      exhibitId: 'EXH-001',
      custodian: 'Det. A',
      notes: 'ok',
    });
  });

  it('maintains unbroken prevHash -> blockHash integrity across rapid sequential appends', async () => {
    let chain = [];
    for (let i = 0; i < 6; i += 1) {
      const fileHash = await sha256String(`artifact-${i}`);
      const fileMeta = {
        name: `file_${i}.txt`,
        size: 10 + i,
        mimeType: 'text/plain',
        hash: fileHash,
      };
      const sealed = await buildGenesisSealBlock({
        blocks: chain,
        roleId: 'field_officer',
        fileMeta,
        input: {
          caseId: 'CASE-SEQ',
          exhibitId: `EXH-00${i + 1}`,
          custodian: `Custodian ${i}`,
          notes: `Rapid seal ${i}`,
        },
      });
      chain = sealed.nextBlocks;

      const transferred = await buildCustodyTransferBlock({
        blocks: chain,
        roleId: 'lab_analyst',
        exhibit: sealed.newBlock,
        input: {
          fromCustodian: `Custodian ${i}`,
          toCustodian: `Lab ${i}`,
          notes: `Transfer ${i}`,
        },
      });
      chain = transferred.nextBlocks;
    }

    expect(chain).toHaveLength(12);
    const verification = await verifyChain(chain);
    expect(verification).toEqual({
      valid: true,
      checkedCount: 12,
      brokenIndex: null,
      reason: null,
    });
  });

  it('rejects malformed cross-tab storage payloads cleanly via parseValidatedLedger', () => {
    expect(parseValidatedLedger(null)).toBeNull();
    expect(parseValidatedLedger('not-json')).toBeNull();
    expect(parseValidatedLedger('[]')).toBeNull();
    expect(parseValidatedLedger('[{"bad":true}]')).toBeNull();
  });
});
