import express from 'express';
import { createAuthRouter } from './routes/auth.routes';
import { createStudentRouter } from './routes/student.routes';
import { createPoolRouter } from './routes/pool.routes';
import { createScholarshipRouter } from './routes/scholarship.routes';
import { createWalletDeclarationRouter } from './routes/walletDeclaration.routes';
import { createWithdrawalRouter } from './routes/withdrawal.routes';
import { createCharityRouter } from './routes/charity.routes';
import { notFoundHandler, errorHandler } from './middlewares/error.middleware';

function defaultDependencies() {
  const { withDatabase } = require('./config/db');
  const staff = require('./services/staff.service');
  const student = require('./services/student.service');
  const pool = require('./services/pool.service');
  const scholarship = require('./services/scholarship.service');
  const rootApproval = require('./services/rootApproval.service');
  const withdrawalRequest = require('./services/withdrawalRequest.service');
  const withdrawalReview = require('./services/withdrawalReview.service');
  const studentAccount = require('./services/studentAccount.service');
  const studentWithdrawal = require('./services/studentWithdrawal.service');
  const walletDeclaration = require('./services/walletDeclaration.service');
  const scope = require('./services/universityScope.service');
  const charityParty = require('./services/charityParty.service');
  const household = require('./services/household.service');
  const campaign = require('./services/campaign.service');
  const payout = require('./services/payout.service');
  const relayer = require('./services/relayer.service');

  const withDb =
    (service: (...args: any[]) => Promise<any>) =>
    (...args: any[]) =>
      withDatabase(() => service(...args));

  return {
    services: {
      staffLogin: withDb(staff.staffLogin),
      setStaffPassword: withDb(staff.setStaffPassword),
      createStudentProfile: withDb(student.createStudentProfile),
      approveEligibility: withDb(student.approveEligibility),
      approveFinance: withDb(student.approveFinance),
      createPool: withDb(pool.createScholarshipPool),
      deployPool: withDb(pool.deployScholarshipPool),
      fundPool: withDb(pool.fundPool),
      recordSponsorFunding: withDb(pool.recordSponsorFunding),
      readPoolBalance: withDb(pool.readPoolBalance),
      issueScholarship: withDb(scholarship.issueScholarship),
      approveRoot: withDb(rootApproval.approveRoot),
      reviewWithdrawalRequest: withDb(withdrawalReview.reviewWithdrawalRequest),
      reviewWithdrawalBatch: withDb(withdrawalReview.reviewWithdrawalBatch),
      setStudentTemporaryPassword: withDb(studentAccount.setStudentTemporaryPassword),
      listWalletDeclarations: withDb(walletDeclaration.listWalletDeclarations),
      approveWalletDeclaration: withDb(walletDeclaration.approveWalletDeclaration),
      rejectWalletDeclaration: withDb(walletDeclaration.rejectWalletDeclaration),
      listUniversityStudents: withDb(student.listUniversityStudents),
      listUniversityPools: withDb(pool.listUniversityPools),
      listUniversityWithdrawalRequests: withDb(withdrawalRequest.listUniversityWithdrawalRequests),
      studentLogin: withDb(studentAccount.studentLogin),
      changeStudentPassword: withDb(studentAccount.changeStudentPassword),
      readStudentOverview: withDb(studentAccount.readStudentOverview),
      buildWalletChallenge: withDb(walletDeclaration.buildWalletChallenge),
      declareStudentWallet: withDb(walletDeclaration.declareStudentWallet),
      readOwnEncryptedNote: withDb(studentWithdrawal.readOwnEncryptedNote),
      prepareOwnWithdrawal: withDb(studentWithdrawal.prepareOwnWithdrawal),
      submitOwnWithdrawal: withDb(studentWithdrawal.submitOwnWithdrawal),
    },
    charity: {
      memberLogin: withDb(charityParty.memberLogin),
      applyForRegistration: withDb(charityParty.applyForRegistration),
      listRegistrations: withDb(charityParty.listRegistrations),
      reviewRegistration: withDb(charityParty.reviewRegistration),
      listHouseholds: withDb(household.listHouseholds),
      addHousehold: withDb(household.addHousehold),
      listHouseholdLists: withDb(household.listHouseholdLists),
      submitHouseholdList: withDb(household.submitHouseholdList),
      reviewHouseholdList: withDb(household.reviewHouseholdList),
      readPublishedLists: withDb(household.readPublishedLists),
      listDonationBatches: withDb(campaign.listDonationBatches),
      enterDonationBatch: withDb(campaign.enterDonationBatch),
      reviewDonationBatch: withDb(campaign.reviewDonationBatch),
      createCampaign: withDb(campaign.createCampaign),
      listCampaigns: withDb(campaign.listCampaigns),
      readCampaignSummary: withDb(campaign.readCampaignSummary),
      readCampaignPayouts: withDb(campaign.readCampaignPayouts),
      listPayoutRequests: withDb(payout.listPayoutRequests),
      submitPayoutRequest: withDb(payout.submitPayoutRequest),
      reviewPayoutRequest: withDb(payout.reviewPayoutRequest),
      recordPayout: withDb(payout.recordPayout),
      listDisputes: withDb(payout.listDisputes),
      resolvePayoutDispute: withDb(payout.resolvePayoutDispute),
      relayRecipientAnswer: withDb(relayer.relayRecipientAnswer),
    },
    scope: {
      poolUniversityId: scope.poolUniversityId,
      withdrawalRequestUniversityId: scope.withdrawalRequestUniversityId,
    },
  };
}

function createApp(dependencies: any = defaultDependencies()) {
  const app = express();

  app.set('json replacer', (_key: string, value: unknown) => (typeof value === 'bigint' ? value.toString() : value));

  app.use(express.json({ limit: '64kb' }));

  app.use('/api', createAuthRouter(dependencies));
  app.use('/api', createStudentRouter(dependencies));
  app.use('/api', createPoolRouter(dependencies));
  app.use('/api', createScholarshipRouter(dependencies));
  app.use('/api', createWalletDeclarationRouter(dependencies));
  app.use('/api', createWithdrawalRouter(dependencies));
  app.use('/api', createCharityRouter(dependencies));

  app.use('/api', notFoundHandler);

  app.use(errorHandler);

  return app;
}

export { createApp, defaultDependencies };
