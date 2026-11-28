import {
  listWalletDeclarations,
  approveWalletDeclaration,
  rejectWalletDeclaration,
} from '../services/walletDeclaration.service';
import { callWithDatabase } from '../config/db';
import { printJson } from '../utils/serviceOutput';

async function runListWalletDeclarationsCli(args: string[] = process.argv.slice(2)) {
  const [universityId, staffId, status] = args;

  if (!universityId || !staffId) {
    throw new Error(
      'Usage: npm run wallet:declarations -- <universityId> <staffId> [PENDING|APPROVED|REJECTED]' +
        ' | staffId must have role STUDENT_AFFAIRS',
    );
  }

  printJson(await callWithDatabase(listWalletDeclarations, universityId, staffId, status));
}

async function runApproveWalletDeclarationCli(args: string[] = process.argv.slice(2)) {
  const [universityId, staffId, declarationId] = args;

  if (!universityId || !staffId || !declarationId) {
    throw new Error(
      'Usage: npm run wallet:approve -- <universityId> <staffId> <declarationId> | staffId must have role STUDENT_AFFAIRS',
    );
  }

  printJson(await callWithDatabase(approveWalletDeclaration, universityId, staffId, declarationId));
}

async function runRejectWalletDeclarationCli(args: string[] = process.argv.slice(2)) {
  const [universityId, staffId, declarationId, ...reasonParts] = args;
  const reason = reasonParts.join(' ').trim();

  if (!universityId || !staffId || !declarationId || !reason) {
    throw new Error(
      'Usage: npm run wallet:reject -- <universityId> <staffId> <declarationId> <reason>' +
        ' | staffId must have role STUDENT_AFFAIRS',
    );
  }

  printJson(await callWithDatabase(rejectWalletDeclaration, universityId, staffId, declarationId, reason));
}

const SUBCOMMANDS: Record<string, (args: string[]) => Promise<void>> = {
  list: runListWalletDeclarationsCli,
  approve: runApproveWalletDeclarationCli,
  reject: runRejectWalletDeclarationCli,
};

async function runWalletDeclarationCli(argv: string[] = process.argv.slice(2)) {
  const [subcommand, ...rest] = argv;
  const handler = subcommand ? SUBCOMMANDS[subcommand] : undefined;

  if (!handler) {
    throw new Error('Usage: npx ts-node src/cli/walletDeclaration.cli.ts <list|approve|reject> ...');
  }

  await handler(rest);
}

export {
  runWalletDeclarationCli,
  runListWalletDeclarationsCli,
  runApproveWalletDeclarationCli,
  runRejectWalletDeclarationCli,
};

if (require.main === module) {
  runWalletDeclarationCli().catch(require('./errorHandler').handleCliError);
}
