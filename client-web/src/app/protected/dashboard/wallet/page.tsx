import { useState } from 'react'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import { Field } from '@/components/Form'
import Loading from '@/components/Loading'
import Notice, { type NoticeMessage } from '@/components/Notice'
import PageHeader from '@/components/PageHeader'
import { MIN_BACKUP_PASSWORD_LENGTH, downloadJson, encryptBackup, generateNoteKeyPair, type StudentSecrets } from '@/crypto'
import { useStudentOverview } from '@/hooks/student'
import { useWalletActions } from '@/hooks/wallet'
import { useSecretsStore } from '@/store/secretsSlice'
import { shortHex } from '@/utils/format'
import { prover } from '@/workers/proverClient'
import { hasMetaMask, obtainWallet, signOwnershipMessage, type WalletSource } from './component/walletSource'

export default function WalletPage() {
  const { overview, isLoading, error } = useStudentOverview()
  const { declare } = useWalletActions()
  const keep = useSecretsStore((state) => state.keep)

  const [poolId, setPoolId] = useState('')
  const [source, setSource] = useState<WalletSource>('new')
  const [secrets, setSecrets] = useState<StudentSecrets | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [backedUp, setBackedUp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<NoticeMessage | null>(null)

  if (!overview) return <Loading isLoading={isLoading} error={error} />
  const openPools = overview.declarablePools

  async function step(action: () => Promise<void>) {
    setBusy(true)
    setMessage(null)
    try {
      await action()
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  // 1. Ví, khoá mở note, sk/pk đều sinh trên máy (sk/pk bằng WASM trong worker).
  const generateKeys = () =>
    step(async () => {
      const pool = openPools.find((p) => p.poolId === poolId)
      if (!pool) throw new Error('Choose a scholarship program first')
      const wallet = await obtainWallet(source)
      const noteKeys = generateNoteKeyPair()
      const spending = await prover.newSpendingKeys()
      setSecrets({
        studentId: overview.studentId,
        poolId: pool.poolId,
        chainId: pool.chainId,
        walletAddress: wallet.address,
        walletPrivateKey: wallet.privateKey,
        notePrivateKey: noteKeys.privateKey,
        notePublicKey: noteKeys.publicKey,
        sk: spending.sk,
        pk: spending.pk,
      })
      setBackedUp(false)
    })

  // 2. Bắt buộc tải tệp sao lưu (mã hoá bằng mật khẩu sinh viên) trước khi nộp.
  const backup = () =>
    step(async () => {
      if (!secrets) return
      if (password !== confirm) throw new Error('The two backup-file passwords do not match')
      const file = await encryptBackup(secrets, password)
      downloadJson(`tadmv-khoa-${secrets.studentId}-${secrets.poolId.slice(-6)}.json`, file)
      keep(secrets)
      setBackedUp(true)
      setPassword('')
      setConfirm('')
    })

  // 3. Ký tin nhắn do server dựng rồi nộp — chỉ phần công khai rời khỏi máy.
  const submitDeclaration = () =>
    step(async () => {
      if (!secrets) return
      await declare({
        parts: {
          poolId: secrets.poolId,
          walletAddress: secrets.walletAddress,
          publicKey: secrets.notePublicKey,
          spendingPublicKey: secrets.pk,
        },
        sign: (text) => signOwnershipMessage(text, secrets.walletAddress, secrets.walletPrivateKey),
      })
      setMessage({ kind: 'ok', text: 'Declaration submitted. Waiting for the Student Affairs Office to review it.' })
      setSecrets(null)
    })

  return (
    <>
      <PageHeader
        title="Declare payout wallet"
        description="The wallet, the note-decryption key and the spending key (sk) are all generated on your device. The university receives only the public parts and the wallet signature."
      />
      <Notice message={message} />

      {!overview.canDeclareWallet && <CardSection><p>Your eligibility and funding have not been approved yet.</p></CardSection>}

      {overview.canDeclareWallet && (
        <CardSection title="1. Generate keys on this device">
          {openPools.length === 0 && !secrets ? (
            <p className="muted">No program left to declare for (already declared or already awarded).</p>
          ) : (
            <div className="inline-form">
              <Field label="Scholarship program">
                <select value={poolId} onChange={(e) => setPoolId(e.target.value)} disabled={Boolean(secrets)}>
                  <option value="">— select —</option>
                  {openPools.map((pool) => (
                    <option key={pool.poolId} value={pool.poolId}>{pool.programName}</option>
                  ))}
                </select>
              </Field>
              <Field label="Payout wallet">
                <select value={source} onChange={(e) => setSource(e.target.value as WalletSource)} disabled={Boolean(secrets)}>
                  <option value="new">Create a new wallet in the page</option>
                  <option value="metamask" disabled={!hasMetaMask()}>MetaMask{hasMetaMask() ? '' : ' (not installed)'}</option>
                </select>
              </Field>
              <Button onClick={generateKeys} disabled={busy || Boolean(secrets) || !poolId}>
                {busy && !secrets ? 'Generating keys…' : 'Generate keys'}
              </Button>
            </div>
          )}
          {secrets && (
            <dl className="kv">
              <dt>Wallet</dt><dd><code>{secrets.walletAddress}</code></dd>
              <dt>Note public key</dt><dd><code title={secrets.notePublicKey}>{shortHex(secrets.notePublicKey, 10)}</code></dd>
              <dt>pk = Poseidon(sk)</dt><dd><code>{secrets.pk}</code></dd>
            </dl>
          )}
        </CardSection>
      )}

      {secrets && (
        <CardSection title="2. Download the key backup file (required)">
          <p className="notice notice-warn">
            This file holds your private keys{secrets.walletPrivateKey ? ' (including the wallet key)' : ''}. If you lose the file or forget its password, nobody can recover
            them — not even the university — and you lose your scholarship.
          </p>
          <div className="inline-form">
            <Field label="Backup file password" hint={`At least ${MIN_BACKUP_PASSWORD_LENGTH} characters, different from your account password`}>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label="Re-enter password">
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            <Button onClick={backup} disabled={busy || !password}>Download backup file</Button>
          </div>
          {backedUp && <p className="notice notice-ok">Backup file downloaded. Keep it safe.</p>}
        </CardSection>
      )}

      {secrets && (
        <CardSection title="3. Sign and submit the declaration">
          <p className="muted">
            The page asks the university for a message (chain ID, pool address, wallet, public key and a one-time nonce), then signs it with your wallet.
          </p>
          <Button onClick={submitDeclaration} disabled={busy || !backedUp}>
            {backedUp ? 'Sign and submit' : 'Download the backup file first'}
          </Button>
        </CardSection>
      )}
    </>
  )
}
