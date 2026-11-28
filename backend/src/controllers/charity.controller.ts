import type { Request, Response } from 'express';
import {
  CHARITY_SESSION_COOKIE,
  clearedSessionCookie,
  createCharitySession,
  destroySession,
  readSessionToken,
  sessionCookie,
} from '../middlewares/session.middleware';
import { charitySessionOf } from '../middlewares/auth.middleware';
import { HttpError } from '../middlewares/error.middleware';
import { optionalString, requireDecision, requireString, routeParam } from '../validations/request.validation';
import type { AppDependencies, CharityServices } from '../types/dependencies.types';

const LOGIN_FAILED = 'Invalid party code, member id or password';

function requireStringArray(body: any, field: string): string[] {
  const value = body?.[field];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' && typeof item !== 'number')) {
    throw new HttpError(400, `${field} must be an array of amounts`);
  }

  return value.map(String);
}

function requireValue(body: any, field: string): unknown {
  const value = body?.[field];
  if (value === undefined || value === null || value === '') throw new HttpError(400, `${field} is required`);

  return value;
}

function createCharityController(dependencies: AppDependencies) {
  const charity = dependencies.charity as CharityServices;

  async function login(request: Request, response: Response) {
    let identity;
    try {
      identity = await charity.memberLogin(
        requireString(request.body, 'partyCode'),
        requireString(request.body, 'memberId'),
        requireString(request.body, 'password'),
      );
    } catch (error: any) {
      if (error instanceof HttpError) throw error;
      console.error('Charity login failed:', error?.message);
      throw new HttpError(401, LOGIN_FAILED);
    }

    response.setHeader('Set-Cookie', sessionCookie(CHARITY_SESSION_COOKIE, createCharitySession(identity)));
    response.json(identity);
  }

  function logout(request: Request, response: Response) {
    destroySession(readSessionToken(request.headers.cookie, CHARITY_SESSION_COOKIE));
    response.setHeader('Set-Cookie', clearedSessionCookie(CHARITY_SESSION_COOKIE));
    response.json({ loggedOut: true });
  }

  function me(_request: Request, response: Response) {
    const { kind: _kind, expiresAt: _expiresAt, ...session } = charitySessionOf(response);

    response.json(session);
  }

  async function apply(request: Request, response: Response) {
    response.json(
      await charity.applyForRegistration(
        requireString(request.body, 'kind'),
        requireString(request.body, 'code'),
        requireString(request.body, 'name'),
        requireString(request.body, 'account'),
      ),
    );
  }

  async function listRegistrations(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.listRegistrations(session.partyCode, session.memberId));
  }

  async function reviewRegistration(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.reviewRegistration(
        session.partyCode,
        session.memberId,
        routeParam(request, 'code'),
        requireDecision(request.body),
      ),
    );
  }

  async function listHouseholds(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.listHouseholds(session.partyCode, session.memberId));
  }

  async function addHousehold(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.addHousehold(
        session.partyCode,
        session.memberId,
        requireString(request.body, 'householdCode'),
        requireString(request.body, 'pk'),
        requireString(request.body, 'amount'),
      ),
    );
  }

  async function listHouseholdLists(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.listHouseholdLists(session.partyCode, session.memberId));
  }

  async function submitHouseholdList(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.submitHouseholdList(session.partyCode, session.memberId));
  }

  async function reviewHouseholdList(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.reviewHouseholdList(
        session.partyCode,
        session.memberId,
        routeParam(request, 'listId'),
        requireDecision(request.body),
      ),
    );
  }

  async function publishedLists(_request: Request, response: Response) {
    response.json(await charity.readPublishedLists());
  }

  async function listDonationBatches(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.listDonationBatches(session.partyCode, session.memberId));
  }

  async function enterDonationBatch(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.enterDonationBatch(
        session.partyCode,
        session.memberId,
        requireString(request.body, 'reference'),
        requireStringArray(request.body, 'amounts'),
      ),
    );
  }

  async function reviewDonationBatch(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.reviewDonationBatch(
        session.partyCode,
        session.memberId,
        routeParam(request, 'batchId'),
        requireDecision(request.body),
      ),
    );
  }

  async function createCampaign(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.createCampaign(
        session.partyCode,
        session.memberId,
        requireString(request.body, 'name'),
        requireValue(request.body, 'epoch'),
        requireValue(request.body, 'maxPerNullifier'),
        requireValue(request.body, 'disputeWindowSeconds'),
      ),
    );
  }

  async function listCampaigns(_request: Request, response: Response) {
    response.json(await charity.listCampaigns());
  }

  async function campaignSummary(request: Request, response: Response) {
    response.json(await charity.readCampaignSummary(routeParam(request, 'campaignId')));
  }

  async function campaignPayouts(request: Request, response: Response) {
    response.json(await charity.readCampaignPayouts(routeParam(request, 'campaignId')));
  }

  async function listPayoutRequests(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.listPayoutRequests(session.partyCode, session.memberId));
  }

  async function submitPayoutRequest(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.submitPayoutRequest(
        session.partyCode,
        session.memberId,
        requireString(request.body, 'campaignId'),
        requireString(request.body, 'calldata'),
        requireString(request.body, 'bankAccount'),
      ),
    );
  }

  async function reviewPayoutRequest(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.reviewPayoutRequest(
        session.partyCode,
        session.memberId,
        routeParam(request, 'requestId'),
        requireDecision(request.body),
      ),
    );
  }

  async function recordPayout(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.recordPayout(
        session.partyCode,
        session.memberId,
        routeParam(request, 'requestId'),
        requireString(request.body, 'transactionCode'),
      ),
    );
  }

  async function listDisputes(_request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(await charity.listDisputes(session.partyCode, session.memberId));
  }

  async function resolveDispute(request: Request, response: Response) {
    const session = charitySessionOf(response);

    response.json(
      await charity.resolvePayoutDispute(
        session.partyCode,
        session.memberId,
        routeParam(request, 'campaignId'),
        Number(routeParam(request, 'payoutId')),
        requireString(request.body, 'evidence'),
      ),
    );
  }

  async function relayAnswer(request: Request, response: Response) {
    response.json(
      await charity.relayRecipientAnswer(
        requireString(request.body, 'campaignId'),
        requireValue(request.body, 'payoutId'),
        requireString(request.body, 'answer'),
        requireString(request.body, 'calldata'),
        request.ip ?? optionalString(request.headers, 'x-forwarded-for') ?? 'unknown',
      ),
    );
  }

  return {
    login,
    logout,
    me,
    apply,
    listRegistrations,
    reviewRegistration,
    listHouseholds,
    addHousehold,
    listHouseholdLists,
    submitHouseholdList,
    reviewHouseholdList,
    publishedLists,
    listDonationBatches,
    enterDonationBatch,
    reviewDonationBatch,
    createCampaign,
    listCampaigns,
    campaignSummary,
    campaignPayouts,
    listPayoutRequests,
    submitPayoutRequest,
    reviewPayoutRequest,
    recordPayout,
    listDisputes,
    resolveDispute,
    relayAnswer,
  };
}

export { createCharityController };
