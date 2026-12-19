export const ROLES = [
  {
    id: 'field_officer',
    label: 'FIELD OFFICER',
    shortDesc: 'Full Intake, Verify & Custody Transfer',
    canSeal: true,
    canVerify: true,
    canLogVerify: true,
    canTransfer: true,
    canSimulateTamper: true,
    canExport: true,
  },
  {
    id: 'lab_analyst',
    label: 'LAB ANALYST',
    shortDesc: 'Verify, Log Audits & Transfer Custody (Intake Locked)',
    canSeal: false,
    canVerify: true,
    canLogVerify: true,
    canTransfer: true,
    canSimulateTamper: true,
    canExport: true,
  },
  {
    id: 'court_auditor',
    label: 'COURT AUDITOR',
    shortDesc: 'Read-Only Forensic Verification, Merkle Proof & Exports',
    canSeal: false,
    canVerify: true,
    canLogVerify: false,
    canTransfer: false,
    canSimulateTamper: false,
    canExport: true,
  },
];

export function getRoleConfig(roleId) {
  return ROLES.find((r) => r.id === roleId) || ROLES[0];
}
