import test from 'node:test';
import assert from 'node:assert/strict';
import { CharityParty } from '../models/charityParty.model';
import { CharityMember } from '../models/charityMember.model';
import { CharityDeployment } from '../models/charityDeployment.model';
import { CharityHousehold } from '../models/charityHousehold.model';
import { CharityHouseholdList } from '../models/charityHouseholdList.model';
import { CharityDonationBatch } from '../models/charityDonationBatch.model';
import { CharityCampaign } from '../models/charityCampaign.model';
import { CharityPayoutRequest } from '../models/charityPayoutRequest.model';
import { decodeDisbursementCalldata } from '../services/payout.service';
import { allowAttempt, relayRecipientAnswer, resetRelayLimits } from '../services/relayer.service';

const MODELS = [
  CharityParty,
  CharityMember,
  CharityDeployment,
  CharityHousehold,
  CharityHouseholdList,
  CharityDonationBatch,
  CharityCampaign,
  CharityPayoutRequest,
];

const SECRET_FIELDS = ['sk', 'view', 'siblings', 'directions', 'merkle_index', 'merkleIndex', 'pin'];

function calldataWith(words: string[]) {
  const body = words.map((word) => word.replace(/^0x/, '').padStart(64, '0')).join('');

  return '0x' + body + '0'.repeat(4992 * 2 - body.length);
}

test('charity: no charity collection stores a recipient secret or Merkle path', () => {
  const offenders: string[] = [];

  for (const model of MODELS) {
    for (const field of Object.keys(model.schema.paths)) {
      const leaf = field.split('.').pop() as string;
      if (SECRET_FIELDS.includes(leaf)) offenders.push(`${model.collection.collectionName}.${field}`);
    }
  }

  assert.deepEqual(offenders, []);
});

test('charity: every charity collection keeps the charity_ prefix', () => {
  for (const model of MODELS) {
    assert.match(model.collection.collectionName, /^charity_/);
  }
});

test('charity: calldata is decoded word by word in the public input order', () => {
  const organization = '0xdcdeee40a8e82bb4ab37431a8675ea4441329b81';
  const decoded = decodeDisbursementCalldata(
    calldataWith(['0x11', '0x22', (500000).toString(16), (202611).toString(16), organization]),
  );

  assert.equal(decoded.root, '0x' + '11'.padStart(64, '0'));
  assert.equal(decoded.nf, '0x' + '22'.padStart(64, '0'));
  assert.equal(decoded.amount, '500000');
  assert.equal(decoded.epoch, 202611);
  assert.equal(decoded.org, '0x' + organization.slice(2).padStart(64, '0'));
  assert.match(decoded.proofHash, /^0x[0-9a-f]{64}$/);
});

test('charity: calldata of any other length is rejected before reaching the chain', () => {
  const valid = calldataWith(['0x1']);

  assert.throws(() => decodeDisbursementCalldata(valid + '00'), /4992 bytes/);
  assert.throws(() => decodeDisbursementCalldata(valid.slice(0, -2)), /4992 bytes/);
  assert.throws(() => decodeDisbursementCalldata('0xzz' + valid.slice(4)), /4992 bytes/);
});

test('charity: the relayer accepts five answers per address per window, then refuses', () => {
  resetRelayLimits();
  const now = 1_000_000;

  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal(allowAttempt('203.0.113.7', now + attempt), true);
  assert.equal(allowAttempt('203.0.113.7', now + 10), false);
  assert.equal(allowAttempt('198.51.100.9', now + 10), true);
  assert.equal(allowAttempt('203.0.113.7', now + 10 * 60 * 1000 + 1), true);
  resetRelayLimits();
});

test('charity: the relayer checks the answer and the calldata before using any rate-limit slot', async () => {
  resetRelayLimits();

  await assert.rejects(relayRecipientAnswer('x', 0, 'maybe', calldataWith(['0x1']), 'k'), /received or not_received/);
  await assert.rejects(relayRecipientAnswer('x', -1, 'received', calldataWith(['0x1']), 'k'), /non-negative/);
  await assert.rejects(relayRecipientAnswer('x', 0, 'received', '0x1234', 'k'), /4992 bytes/);
  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal(allowAttempt('k'), true);
  resetRelayLimits();
});
