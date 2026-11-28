import crypto from 'crypto';
import type { Request, Response } from 'express';
import { staffSessionOf, studentSessionOf } from '../middlewares/auth.middleware';
import { HttpError } from '../middlewares/error.middleware';
import { requireString, routeParam } from '../validations/request.validation';
import type { AppDependencies } from '../types/dependencies.types';

const CHALLENGE_TTL_MS = 10 * 60 * 1000;

function createWalletDeclarationController(dependencies: AppDependencies) {
  const { services } = dependencies;
  const newNonce = dependencies.newNonce ?? (() => crypto.randomBytes(32).toString('hex'));

  async function listDeclarations(request: Request, response: Response) {
    const session = staffSessionOf(response);
    const status = typeof request.query.status === 'string' ? request.query.status : undefined;

    response.json(await services.listWalletDeclarations(session.universityId, session.staffId, status));
  }

  async function approveDeclaration(request: Request, response: Response) {
    const session = staffSessionOf(response);

    response.json(
      await services.approveWalletDeclaration(
        session.universityId,
        session.staffId,
        routeParam(request, 'declarationId'),
      ),
    );
  }

  async function rejectDeclaration(request: Request, response: Response) {
    const session = staffSessionOf(response);

    response.json(
      await services.rejectWalletDeclaration(
        session.universityId,
        session.staffId,
        routeParam(request, 'declarationId'),
        requireString(request.body, 'reason'),
      ),
    );
  }

  async function buildChallenge(request: Request, response: Response) {
    const session = studentSessionOf(response);
    const nonce = newNonce();

    const challenge = await services.buildWalletChallenge(session.universityId, session.studentId, request.body, nonce);

    session.walletChallenge = {
      nonce,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    };
    response.json(challenge);
  }

  async function declareWallet(request: Request, response: Response) {
    const session = studentSessionOf(response);
    const challenge = session.walletChallenge;

    delete session.walletChallenge;

    if (!challenge || challenge.expiresAt <= Date.now()) {
      throw new HttpError(400, 'Request a new signing message first');
    }

    response.json(
      await services.declareStudentWallet(session.universityId, session.studentId, request.body, challenge.nonce),
    );
  }

  return {
    listDeclarations,
    approveDeclaration,
    rejectDeclaration,
    buildChallenge,
    declareWallet,
  };
}

export { createWalletDeclarationController };
