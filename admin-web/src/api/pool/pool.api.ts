import { authFetcher } from '@/config/authFetcher'
import type { FundingRecordRaw, PoolRaw } from '@/types/pool'

/* ================= GET ALL ================= */
export async function getAllPoolsApi(): Promise<PoolRaw[]> {
  return authFetcher<PoolRaw[]>('/pools', { method: 'GET' })
}

/* ================= CREATE (KH-TC) ================= */
export async function createPoolApi(programName: string): Promise<void> {
  await authFetcher('/pools', { method: 'POST', data: { programName } })
}

/* ================= DEPLOY (KH-TC) ================= */
export async function deployPoolApi(poolId: string, initialFundingWei: string): Promise<void> {
  await authFetcher(`/pools/${poolId}/deploy`, { method: 'POST', data: { initialFundingWei } })
}

/* ================= FUND — chỉ chạy trên Ganache (tài khoản mở khoá sẵn) ================= */
export async function fundPoolApi(poolId: string, amountWei: string, sponsorAddress: string): Promise<void> {
  await authFetcher(`/pools/${poolId}/fund`, { method: 'POST', data: { amountWei, sponsorAddress } })
}

/* ================= RECORD SPONSOR FUNDING — Sepolia, nhà tài trợ tự chuyển (S1) ================= */
export async function recordFundingApi(poolId: string, transactionHash: string): Promise<FundingRecordRaw> {
  return authFetcher<FundingRecordRaw>(`/pools/${poolId}/fundings`, { method: 'POST', data: { transactionHash } })
}

/* ================= BALANCE ================= */
export async function getPoolBalanceApi(poolId: string): Promise<{ balanceWei: string }> {
  return authFetcher<{ balanceWei: string }>(`/pools/${poolId}/balance`, { method: 'GET' })
}

/* ================= APPROVE ROOT (CTSV) ================= */
export async function approveRootApi(poolId: string): Promise<void> {
  await authFetcher(`/pools/${poolId}/root/approve`, { method: 'POST' })
}
