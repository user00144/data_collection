import type {
  FixedWorkerId,
  FixedWorkerSpec,
  PackageId,
  PackageSpec,
  TaskSpec,
  VerificationTable,
} from './vlaPlan';

export interface PublicClaimInfo {
  packageId: PackageId;
  applicantName: string;
  claimedAt: string;
  comment: string;
}

export interface RegistrationSettings {
  isOpen: boolean;
  allowSelfCancel: boolean;
  noticeMessage: string;
  opensAt: string | null;
  closesAt: string | null;
}

export interface PublicState {
  version: number;
  serverTime: string;
  settings: RegistrationSettings;
  claims: Record<PackageId, PublicClaimInfo | null>;
  fixedWorkerNames: Record<FixedWorkerId, string>;
  summary: {
    totalSeats: number;
    claimedCount: number;
    remainingCount: number;
    group1Remaining: number;
    group2Remaining: number;
  };
  plan: {
    tasks: TaskSpec[];
    packages: PackageSpec[];
    fixedWorkers: FixedWorkerSpec[];
    verification: VerificationTable;
  };
}

export type ClaimErrorCode =
  | 'INVALID_INPUT'
  | 'REGISTRATION_CLOSED'
  | 'PACKAGE_ALREADY_CLAIMED'
  | 'DUPLICATE_APPLICANT'
  | 'FIXED_WORKER_EXCLUDED'
  | 'CLAIM_NOT_FOUND'
  | 'INVALID_PIN'
  | 'SELF_CANCEL_DISABLED'
  | 'UNAUTHORIZED_ADMIN';
