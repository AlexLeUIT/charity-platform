import test from 'node:test';
import assert from 'node:assert/strict';
import { Wallet } from 'ethers';
import {
  buildWalletOwnershipMessage,
  assertWalletOwnership,
  validateDeclarationInput,
} from '../services/walletDeclaration.service';

const POOL_ADDRESS = '0x5fbdb2315678afecb367f032d93f642f64180aa3';
const NOTE_KEY = '0x04' + '11'.repeat(64);
const PK = '0x' + '22'.repeat(32);

async function signedDeclaration(overrides: Record<string, string> = {}) {
  const wallet = Wallet.createRandom();
  const fields = {
    chainId: '1337',
    poolAddress: POOL_ADDRESS,
    walletAddress: wallet.address.toLowerCase(),
    publicKey: NOTE_KEY,
    spendingPublicKey: PK,
    nonce: 'ab'.repeat(32),
  };
  const signature = await wallet.signMessage(buildWalletOwnershipMessage(fields));

  return { wallet, fields: { ...fields, ...overrides }, signature };
}

test('DX7 1b: a message signed by the declared wallet is accepted', async () => {
  const { fields, signature } = await signedDeclaration();

  const message = assertWalletOwnership(fields, signature);

  assert.match(message, /^TADM-V wallet ownership\n/);
  assert.match(message, /\nchainId: 1337\n/);
  assert.match(message, new RegExp('\\nwallet: ' + fields.walletAddress + '\\n'));
});

test('DX7 1b: a signature from ANOTHER wallet is rejected', async () => {
  const { fields } = await signedDeclaration();
  const intruder = Wallet.createRandom();
  const signature = await intruder.signMessage(buildWalletOwnershipMessage(fields));

  assert.throws(() => assertWalletOwnership(fields, signature), /does not match/);
});

test('DX7 1b: a Ganache signature cannot be replayed on Sepolia or on another pool', async () => {
  const onSepolia = await signedDeclaration({ chainId: '11155111' });
  const otherPool = await signedDeclaration({ poolAddress: '0x' + '33'.repeat(20) });

  assert.throws(() => assertWalletOwnership(onSepolia.fields, onSepolia.signature), /does not match/);
  assert.throws(() => assertWalletOwnership(otherPool.fields, otherPool.signature), /does not match/);
});

test('DX7 1b: swapping the ECDH note key or pk breaks the signature', async () => {
  const swappedNoteKey = await signedDeclaration({ publicKey: '0x04' + '44'.repeat(64) });
  const swappedPk = await signedDeclaration({ spendingPublicKey: '0x' + '55'.repeat(32) });

  assert.throws(() => assertWalletOwnership(swappedNoteKey.fields, swappedNoteKey.signature), /does not match/);
  assert.throws(() => assertWalletOwnership(swappedPk.fields, swappedPk.signature), /does not match/);
});

test('DX7 1b: an old signature does not verify against a new nonce', async () => {
  const replay = await signedDeclaration({ nonce: 'cd'.repeat(32) });

  assert.throws(() => assertWalletOwnership(replay.fields, replay.signature), /does not match/);
});

test('DX7 1b: a malformed signature is rejected before recovery', async () => {
  const { fields } = await signedDeclaration();

  assert.throws(() => assertWalletOwnership(fields, '0x1234'), /65-byte/);
});

test('DX7 1b: the declaration input refuses any private key or secret', () => {
  const base = {
    poolId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    walletAddress: '0x' + '66'.repeat(20),
    publicKey: NOTE_KEY,
    spendingPublicKey: PK,
  };

  assert.equal(validateDeclarationInput(base).walletAddress, base.walletAddress);

  for (const field of ['privateKey', 'notePrivateKey', 'sk', 'mnemonic', 'rho', 'note']) {
    assert.throws(
      () => validateDeclarationInput({ ...base, [field]: '0x01' }),
      new RegExp('must NOT contain `' + field + '`'),
      field,
    );
  }
});

test('DX7 1b: malformed public parts are refused', () => {
  const base = {
    poolId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    walletAddress: '0x' + '66'.repeat(20),
    publicKey: NOTE_KEY,
    spendingPublicKey: PK,
  };

  assert.throws(() => validateDeclarationInput({ ...base, poolId: 'x' }), /pool id/);
  assert.throws(() => validateDeclarationInput({ ...base, walletAddress: '0x12' }), /wallet address/);
  assert.throws(() => validateDeclarationInput({ ...base, publicKey: '0x02' + '11'.repeat(32) }), /uncompressed/);
  assert.throws(() => validateDeclarationInput({ ...base, spendingPublicKey: '0x12' }), /32-byte/);
});
