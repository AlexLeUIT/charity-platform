import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '@/components/Button'
import { Field } from '@/components/Form'
import Notice, { type NoticeMessage } from '@/components/Notice'
import { charityApi } from '@/api/charity/charity.api'

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

export default function CharityLoginPage() {
  const navigate = useNavigate()
  const [partyCode, setPartyCode] = useState('')
  const [memberId, setMemberId] = useState('')
  const [password, setPassword] = useState('')
  const [loginMessage, setLoginMessage] = useState<NoticeMessage | null>(null)
  const [kind, setKind] = useState('ORGANIZATION')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [account, setAccount] = useState('')
  const [applyMessage, setApplyMessage] = useState<NoticeMessage | null>(null)

  async function login(event: FormEvent) {
    event.preventDefault()
    try {
      await charityApi.login(partyCode.trim(), memberId.trim(), password)
      navigate('/charity/dashboard')
    } catch (err) {
      setLoginMessage({ kind: 'error', text: errorText(err) })
    }
  }

  async function apply(event: FormEvent) {
    event.preventDefault()
    try {
      const party = await charityApi.apply({ kind, code: code.trim(), name: name.trim(), account: account.trim() })
      setApplyMessage({ kind: 'ok', text: `Application ${party.code} sent. The regulator will review it.` })
    } catch (err) {
      setApplyMessage({ kind: 'error', text: errorText(err) })
    }
  }

  return (
    <main className="auth-page" style={{ display: 'grid', gap: 24, justifyItems: 'center', padding: 24 }}>
      <form className="auth-card" onSubmit={login}>
        <h1>Charity sign-in</h1>
        <p className="muted">Regulator · Commune · Charity organization</p>
        <Field label="Party code">
          <input name="partyCode" value={partyCode} onChange={(e) => setPartyCode(e.target.value)} required />
        </Field>
        <Field label="Member ID">
          <input name="memberId" value={memberId} onChange={(e) => setMemberId(e.target.value)} required />
        </Field>
        <Field label="Password">
          <input
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Notice message={loginMessage} />
        <Button type="submit">Sign in</Button>
      </form>

      <form className="auth-card" onSubmit={apply}>
        <h2>Apply for registration</h2>
        <p className="muted">A commune or a charity organization applies once. The regulator approves it on-chain.</p>
        <Field label="Party type">
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="ORGANIZATION">Charity organization</option>
            <option value="COMMUNE">Commune</option>
          </select>
        </Field>
        <Field label="Code" hint="A-Z, 0-9 and -, for example HOPE-FUND">
          <input name="code" value={code} onChange={(e) => setCode(e.target.value)} required />
        </Field>
        <Field label="Name">
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Account address">
          <input name="account" value={account} onChange={(e) => setAccount(e.target.value)} required />
        </Field>
        <Notice message={applyMessage} />
        <Button type="submit" variant="secondary">
          Send application
        </Button>
      </form>
    </main>
  )
}
