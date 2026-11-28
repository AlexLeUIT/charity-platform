import express from 'express';
import { requireStaff, requireStudent } from '../middlewares/auth.middleware';
import { createWalletDeclarationController } from '../controllers/walletDeclaration.controller';
import type { AppDependencies } from '../types/dependencies.types';

function createWalletDeclarationRouter(dependencies: AppDependencies) {
  const controller = createWalletDeclarationController(dependencies);
  const router = express.Router();

  router.get('/wallet-declarations', requireStaff('STUDENT_AFFAIRS'), controller.listDeclarations);
  router.post(
    '/wallet-declarations/:declarationId/approve',
    requireStaff('STUDENT_AFFAIRS'),
    controller.approveDeclaration,
  );
  router.post(
    '/wallet-declarations/:declarationId/reject',
    requireStaff('STUDENT_AFFAIRS'),
    controller.rejectDeclaration,
  );

  router.post('/student/wallet/challenge', requireStudent(), controller.buildChallenge);
  router.post('/student/wallet', requireStudent(), controller.declareWallet);

  return router;
}

export { createWalletDeclarationRouter };
