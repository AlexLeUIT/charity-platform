import express from 'express';
import { requireCharityMember } from '../middlewares/auth.middleware';
import { createCharityController } from '../controllers/charity.controller';
import type { AppDependencies } from '../types/dependencies.types';

function createCharityRouter(dependencies: AppDependencies) {
  const controller = createCharityController(dependencies);
  const router = express.Router();
  const commune = requireCharityMember('COMMUNE_OFFICER', 'COMMUNE_LEADER');
  const organization = requireCharityMember('DISPATCHER', 'ACCOUNTANT');

  router.post('/charity/login', controller.login);
  router.post('/charity/logout', controller.logout);
  router.get('/charity/me', requireCharityMember(), controller.me);

  router.post('/charity/registrations', controller.apply);
  router.get('/charity/registrations', requireCharityMember('REGULATOR_OFFICER'), controller.listRegistrations);
  router.post(
    '/charity/registrations/:code/review',
    requireCharityMember('REGULATOR_OFFICER'),
    controller.reviewRegistration,
  );

  router.get('/charity/households', commune, controller.listHouseholds);
  router.post('/charity/households', requireCharityMember('COMMUNE_OFFICER'), controller.addHousehold);
  router.get('/charity/household-lists', commune, controller.listHouseholdLists);
  router.post('/charity/household-lists', requireCharityMember('COMMUNE_OFFICER'), controller.submitHouseholdList);
  router.post(
    '/charity/household-lists/:listId/review',
    requireCharityMember('COMMUNE_LEADER'),
    controller.reviewHouseholdList,
  );
  router.get('/charity/published-lists', controller.publishedLists);

  router.get('/charity/donation-batches', organization, controller.listDonationBatches);
  router.post('/charity/donation-batches', organization, controller.enterDonationBatch);
  router.post(
    '/charity/donation-batches/:batchId/review',
    requireCharityMember('ACCOUNTANT'),
    controller.reviewDonationBatch,
  );

  router.get('/charity/campaigns', controller.listCampaigns);
  router.post('/charity/campaigns', requireCharityMember('ACCOUNTANT'), controller.createCampaign);
  router.get('/charity/campaigns/:campaignId/summary', controller.campaignSummary);
  router.get('/charity/campaigns/:campaignId/payouts', controller.campaignPayouts);

  router.get('/charity/payout-requests', organization, controller.listPayoutRequests);
  router.post('/charity/payout-requests', requireCharityMember('DISPATCHER'), controller.submitPayoutRequest);
  router.post(
    '/charity/payout-requests/:requestId/review',
    requireCharityMember('ACCOUNTANT'),
    controller.reviewPayoutRequest,
  );
  router.post(
    '/charity/payout-requests/:requestId/record',
    requireCharityMember('ACCOUNTANT'),
    controller.recordPayout,
  );

  router.get('/charity/disputes', requireCharityMember('COMMUNE_LEADER', 'REGULATOR_OFFICER'), controller.listDisputes);
  router.post(
    '/charity/campaigns/:campaignId/payouts/:payoutId/resolve',
    requireCharityMember('COMMUNE_LEADER', 'REGULATOR_OFFICER'),
    controller.resolveDispute,
  );

  router.post('/charity/relay/answers', controller.relayAnswer);

  return router;
}

export { createCharityRouter };
