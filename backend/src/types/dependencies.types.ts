type AppServices = {
  staffLogin: (universityId: string, staffId: string, password: string) => Promise<any>;
  setStaffPassword: (universityId: string, actingStaffId: string, staffId: string, password: string) => Promise<any>;
  createStudentProfile: (universityId: string, staffId: string, studentId: number, email: string) => Promise<any>;
  approveEligibility: (
    universityId: string,
    staffId: string,
    studentId: number,
    decision: 'approve' | 'reject',
  ) => Promise<any>;
  approveFinance: (universityId: string, staffId: string, studentId: number, amountWei: string) => Promise<any>;
  createPool: (
    universityId: string,
    staffId: string,
    programName?: string,
    operatingWallet?: string,
    denominationWei?: string,
  ) => Promise<any>;
  deployPool: (poolId: string, staffId: string, initialFundingWei: string) => Promise<any>;
  fundPool: (poolId: string, staffId: string, amountWei: string, sponsorAddress: string) => Promise<any>;
  recordSponsorFunding: (poolId: string, staffId: string, transactionHash: string) => Promise<any>;
  readPoolBalance: (poolId: string) => Promise<any>;
  issueScholarship: (universityId: string, staffId: string, studentId: number) => Promise<any>;
  approveRoot: (poolId: string, staffId: string) => Promise<any>;
  reviewWithdrawalRequest: (requestId: string, staffId: string, decision: 'approve' | 'reject') => Promise<any>;
  reviewWithdrawalBatch: (requestIds: string[], staffId: string, decision: 'approve' | 'reject') => Promise<any>;
  setStudentTemporaryPassword: (
    universityId: string,
    staffId: string,
    studentId: number,
    temporaryPassword: string,
  ) => Promise<any>;
  listWalletDeclarations: (universityId: string, staffId: string, status?: string) => Promise<any>;
  approveWalletDeclaration: (universityId: string, staffId: string, declarationId: string) => Promise<any>;
  rejectWalletDeclaration: (
    universityId: string,
    staffId: string,
    declarationId: string,
    reason: string,
  ) => Promise<any>;
  listUniversityStudents: (universityId: string, staffId: string) => Promise<any>;
  listUniversityPools: (universityId: string, staffId: string) => Promise<any>;
  listUniversityWithdrawalRequests: (universityId: string, staffId: string, status?: string) => Promise<any>;
  studentLogin: (universityId: string, studentId: number, password: string) => Promise<any>;
  changeStudentPassword: (
    universityId: string,
    studentId: number,
    currentPassword: string,
    newPassword: string,
  ) => Promise<any>;
  readStudentOverview: (universityId: string, studentId: number) => Promise<any>;
  buildWalletChallenge: (universityId: string, studentId: number, input: any, nonce: string) => Promise<any>;
  declareStudentWallet: (universityId: string, studentId: number, input: any, nonce: string) => Promise<any>;
  readOwnEncryptedNote: (universityId: string, studentId: number, poolId: string) => Promise<any>;
  prepareOwnWithdrawal: (universityId: string, studentId: number, poolId: string) => Promise<any>;
  submitOwnWithdrawal: (universityId: string, studentId: number, submission: any) => Promise<any>;
};

type CharityServiceName =
  | 'memberLogin'
  | 'applyForRegistration'
  | 'listRegistrations'
  | 'reviewRegistration'
  | 'listHouseholds'
  | 'addHousehold'
  | 'listHouseholdLists'
  | 'submitHouseholdList'
  | 'reviewHouseholdList'
  | 'readPublishedLists'
  | 'listDonationBatches'
  | 'enterDonationBatch'
  | 'reviewDonationBatch'
  | 'createCampaign'
  | 'listCampaigns'
  | 'readCampaignSummary'
  | 'readCampaignPayouts'
  | 'listPayoutRequests'
  | 'submitPayoutRequest'
  | 'reviewPayoutRequest'
  | 'recordPayout'
  | 'listDisputes'
  | 'resolvePayoutDispute'
  | 'relayRecipientAnswer';

type CharityServices = Record<CharityServiceName, (...args: any[]) => Promise<any>>;

type AppDependencies = {
  services: AppServices;
  charity?: CharityServices;
  scope: {
    poolUniversityId: (poolId: string) => Promise<string | null>;
    withdrawalRequestUniversityId: (requestId: string) => Promise<string | null>;
  };
  newNonce?: () => string;
};

export type { AppServices, AppDependencies, CharityServices };
