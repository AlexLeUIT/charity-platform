import { callWithDatabase } from '../config/db';
import {
  applyForRegistration,
  deployCharityPlatform,
  listRegistrations,
  reviewRegistration,
  setMemberPassword,
} from '../services/charityParty.service';
import {
  addHousehold,
  listHouseholdLists,
  listHouseholds,
  readPublishedLists,
  reviewHouseholdList,
  submitHouseholdList,
} from '../services/household.service';
import {
  createCampaign,
  enterDonationBatch,
  listCampaigns,
  listDonationBatches,
  readCampaignPayouts,
  readCampaignSummary,
  reviewDonationBatch,
} from '../services/campaign.service';
import {
  listDisputes,
  listPayoutRequests,
  recordPayout,
  resolvePayoutDispute,
  reviewPayoutRequest,
  submitPayoutRequest,
} from '../services/payout.service';
import { relayRecipientAnswer } from '../services/relayer.service';
import { createRecipientKeys, prepareRecipientInput, proveRecipient } from '../services/recipient.service';
import { readJsonInput } from '../utils/jsonInput';
import { emitJson, printJson } from '../utils/serviceOutput';

function requireArgs(args: string[], count: number, usage: string) {
  if (args.length < count || args.slice(0, count).some((value) => !value)) throw new Error('Usage: ' + usage);

  return args;
}

function decisionOf(value: string | undefined) {
  if (value !== 'approve' && value !== 'reject') throw new Error('decision must be approve or reject');

  return value;
}

function calldataOf(filePath: string) {
  const proof: any = readJsonInput(filePath);
  if (typeof proof?.calldata !== 'string') throw new Error('The proof file has no calldata');

  return proof.calldata;
}

const SUBCOMMANDS: Record<string, (args: string[]) => Promise<void>> = {
  async deploy(args) {
    const [admin, relayer, ...name] = requireArgs(args, 2, 'charity:deploy -- <adminAccount> <relayerAccount> [name]');
    printJson(
      await callWithDatabase(deployCharityPlatform, admin!, relayer!, name.join(' ').trim() || 'Charity regulator'),
    );
  },
  async apply(args) {
    const [kind, code, account, ...name] = requireArgs(
      args,
      4,
      'charity:apply -- <ORGANIZATION|COMMUNE> <code> <account> <name...>',
    );
    printJson(await callWithDatabase(applyForRegistration, kind!, code!, name.join(' '), account!));
  },
  async registrations(args) {
    const [partyCode, memberId] = requireArgs(args, 2, 'charity:registrations -- <regulatorCode> <memberId>');
    printJson(await callWithDatabase(listRegistrations, partyCode!, memberId!));
  },
  async review(args) {
    const [partyCode, memberId, applicantCode, decision] = requireArgs(
      args,
      4,
      'charity:review -- <regulatorCode> <memberId> <applicantCode> <approve|reject>',
    );
    printJson(await callWithDatabase(reviewRegistration, partyCode!, memberId!, applicantCode!, decisionOf(decision)));
  },
  async password(args) {
    const [partyCode, memberId, password] = requireArgs(
      args,
      3,
      'charity:password -- <partyCode> <memberId> <password>',
    );
    printJson(await callWithDatabase(setMemberPassword, partyCode!, memberId!, password!));
  },
  async 'household-add'(args) {
    const [communeCode, memberId, householdCode, pk, amount] = requireArgs(
      args,
      5,
      'household:add -- <communeCode> <officerId> <householdCode> <pk> <amount>',
    );
    printJson(await callWithDatabase(addHousehold, communeCode!, memberId!, householdCode!, pk!, amount!));
  },
  async households(args) {
    const [communeCode, memberId] = requireArgs(args, 2, 'household:list -- <communeCode> <memberId>');
    printJson(await callWithDatabase(listHouseholds, communeCode!, memberId!));
  },
  async 'household-submit'(args) {
    const [communeCode, memberId] = requireArgs(args, 2, 'household:submit -- <communeCode> <officerId>');
    printJson(await callWithDatabase(submitHouseholdList, communeCode!, memberId!));
  },
  async 'household-lists'(args) {
    const [communeCode, memberId] = requireArgs(args, 2, 'household:lists -- <communeCode> <memberId>');
    printJson(await callWithDatabase(listHouseholdLists, communeCode!, memberId!));
  },
  async 'household-publish'(args) {
    const [communeCode, memberId, listId, decision] = requireArgs(
      args,
      4,
      'household:publish -- <communeCode> <leaderId> <listId> <approve|reject>',
    );
    printJson(await callWithDatabase(reviewHouseholdList, communeCode!, memberId!, listId!, decisionOf(decision)));
  },
  async 'published-lists'() {
    printJson(await callWithDatabase(readPublishedLists));
  },
  async 'donation-enter'(args) {
    const [organizationCode, memberId, reference, ...amounts] = requireArgs(
      args,
      4,
      'donation:enter -- <organizationCode> <memberId> <reference> <amount...>',
    );
    printJson(await callWithDatabase(enterDonationBatch, organizationCode!, memberId!, reference!, amounts));
  },
  async donations(args) {
    const [organizationCode, memberId] = requireArgs(args, 2, 'donation:list -- <organizationCode> <memberId>');
    printJson(await callWithDatabase(listDonationBatches, organizationCode!, memberId!));
  },
  async 'donation-review'(args) {
    const [organizationCode, memberId, batchId, decision] = requireArgs(
      args,
      4,
      'donation:review -- <organizationCode> <accountantId> <batchId> <approve|reject>',
    );
    printJson(
      await callWithDatabase(reviewDonationBatch, organizationCode!, memberId!, batchId!, decisionOf(decision)),
    );
  },
  async 'campaign-create'(args) {
    const [organizationCode, memberId, epoch, maxPerNullifier, disputeWindow, ...name] = requireArgs(
      args,
      6,
      'campaign:create -- <organizationCode> <accountantId> <epoch> <maxPerNullifier> <disputeWindowSeconds> <name...>',
    );
    printJson(
      await callWithDatabase(
        createCampaign,
        organizationCode!,
        memberId!,
        name.join(' '),
        epoch,
        maxPerNullifier,
        disputeWindow,
      ),
    );
  },
  async campaigns() {
    printJson(await callWithDatabase(listCampaigns));
  },
  async 'campaign-summary'(args) {
    const [campaignId] = requireArgs(args, 1, 'campaign:summary -- <campaignId>');
    printJson(await callWithDatabase(readCampaignSummary, campaignId!));
  },
  async 'campaign-payouts'(args) {
    const [campaignId] = requireArgs(args, 1, 'campaign:payouts -- <campaignId>');
    printJson(await callWithDatabase(readCampaignPayouts, campaignId!));
  },
  async 'recipient-keys'(args) {
    const [outputFile, sk] = args;
    emitJson(outputFile, createRecipientKeys(sk));
  },
  async 'recipient-prepare'(args) {
    const [campaignId, pk, card, amount, outputFile, purpose = 'payout', payoutId] = requireArgs(
      args,
      5,
      'recipient:prepare -- <campaignId> <pk> <card> <amount> <output.json> [payout | received <payoutId> | not_received <payoutId>]',
    );
    if (!['payout', 'received', 'not_received'].includes(purpose)) {
      throw new Error('purpose must be payout, received or not_received');
    }
    emitJson(
      outputFile,
      await callWithDatabase(prepareRecipientInput, campaignId!, pk!, card, amount!, purpose as any, payoutId),
    );
  },
  async 'recipient-prove'(args) {
    const [inputFile, outputFile] = requireArgs(args, 1, 'recipient:prove -- <input.json> [output.json]');
    emitJson(outputFile, proveRecipient(readJsonInput(inputFile)));
  },
  async 'payout-submit'(args) {
    const [organizationCode, memberId, campaignId, proofFile, bankAccount] = requireArgs(
      args,
      5,
      'payout:submit -- <organizationCode> <dispatcherId> <campaignId> <proof.json> <bankAccount>',
    );
    printJson(
      await callWithDatabase(
        submitPayoutRequest,
        organizationCode!,
        memberId!,
        campaignId!,
        calldataOf(proofFile!),
        bankAccount!,
      ),
    );
  },
  async payouts(args) {
    const [organizationCode, memberId] = requireArgs(args, 2, 'payout:list -- <organizationCode> <memberId>');
    printJson(await callWithDatabase(listPayoutRequests, organizationCode!, memberId!));
  },
  async 'payout-review'(args) {
    const [organizationCode, memberId, requestId, decision] = requireArgs(
      args,
      4,
      'payout:review -- <organizationCode> <accountantId> <requestId> <approve|reject>',
    );
    printJson(
      await callWithDatabase(reviewPayoutRequest, organizationCode!, memberId!, requestId!, decisionOf(decision)),
    );
  },
  async 'payout-record'(args) {
    const [organizationCode, memberId, requestId, transactionCode] = requireArgs(
      args,
      4,
      'payout:record -- <organizationCode> <accountantId> <requestId> <transactionCode>',
    );
    printJson(await callWithDatabase(recordPayout, organizationCode!, memberId!, requestId!, transactionCode!));
  },
  async 'relay-answer'(args) {
    const [campaignId, payoutId, answer, proofFile] = requireArgs(
      args,
      4,
      'relay:answer -- <campaignId> <payoutId> <received|not_received> <proof.json>',
    );
    printJson(
      await callWithDatabase(relayRecipientAnswer, campaignId!, payoutId, answer!, calldataOf(proofFile!), 'cli'),
    );
  },
  async disputes(args) {
    const [partyCode, memberId] = requireArgs(args, 2, 'dispute:list -- <partyCode> <memberId>');
    printJson(await callWithDatabase(listDisputes, partyCode!, memberId!));
  },
  async 'dispute-resolve'(args) {
    const [partyCode, memberId, campaignId, payoutId, ...evidence] = requireArgs(
      args,
      5,
      'dispute:resolve -- <partyCode> <memberId> <campaignId> <payoutId> <evidence...>',
    );
    printJson(
      await callWithDatabase(
        resolvePayoutDispute,
        partyCode!,
        memberId!,
        campaignId!,
        Number(payoutId),
        evidence.join(' '),
      ),
    );
  },
};

async function runCharityCli(argv: string[] = process.argv.slice(2)) {
  const [subcommand, ...rest] = argv;
  const handler = subcommand ? SUBCOMMANDS[subcommand] : undefined;
  if (!handler)
    throw new Error('Usage: npx ts-node src/cli/charity.cli.ts <' + Object.keys(SUBCOMMANDS).join('|') + '>');

  await handler(rest);
}

export { runCharityCli };

if (require.main === module) {
  runCharityCli().catch(require('./errorHandler').handleCliError);
}
