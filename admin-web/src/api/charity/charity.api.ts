import { axiosBase } from '@/config/axiosBase'
import type {
  CampaignRaw,
  CharityMemberRaw,
  DisputeRaw,
  DonationBatchRaw,
  HouseholdListRaw,
  HouseholdRaw,
  PartyRaw,
  PayoutRequestRaw,
} from '@/types/charity/charity.raw'

async function get<T>(url: string): Promise<T> {
  return (await axiosBase.get<T>(url)).data
}

async function post<T>(url: string, body: unknown = {}): Promise<T> {
  return (await axiosBase.post<T>(url, body)).data
}

export const charityApi = {
  login: (partyCode: string, memberId: string, password: string) =>
    post<CharityMemberRaw>('/charity/login', { partyCode, memberId, password }),
  logout: () => post('/charity/logout'),
  me: () => get<CharityMemberRaw>('/charity/me'),
  apply: (body: { kind: string; code: string; name: string; account: string }) =>
    post<PartyRaw>('/charity/registrations', body),
  registrations: () => get<PartyRaw[]>('/charity/registrations'),
  reviewRegistration: (code: string, decision: 'approve' | 'reject') =>
    post<PartyRaw>(`/charity/registrations/${code}/review`, { decision }),
  households: () => get<HouseholdRaw[]>('/charity/households'),
  addHousehold: (body: { householdCode: string; pk: string; amount: string }) =>
    post<HouseholdRaw>('/charity/households', body),
  householdLists: () => get<HouseholdListRaw[]>('/charity/household-lists'),
  submitHouseholdList: () => post<HouseholdListRaw>('/charity/household-lists'),
  reviewHouseholdList: (listId: string, decision: 'approve' | 'reject') =>
    post<HouseholdListRaw>(`/charity/household-lists/${listId}/review`, { decision }),
  donationBatches: () => get<DonationBatchRaw[]>('/charity/donation-batches'),
  enterDonationBatch: (reference: string, amounts: string[]) =>
    post<DonationBatchRaw>('/charity/donation-batches', { reference, amounts }),
  reviewDonationBatch: (batchId: string, decision: 'approve' | 'reject') =>
    post<DonationBatchRaw>(`/charity/donation-batches/${batchId}/review`, { decision }),
  campaigns: () => get<CampaignRaw[]>('/charity/campaigns'),
  createCampaign: (body: { name: string; epoch: number; maxPerNullifier: number; disputeWindowSeconds: number }) =>
    post<CampaignRaw>('/charity/campaigns', body),
  payoutRequests: () => get<PayoutRequestRaw[]>('/charity/payout-requests'),
  submitPayoutRequest: (campaignId: string, calldata: string, bankAccount: string) =>
    post<PayoutRequestRaw>('/charity/payout-requests', { campaignId, calldata, bankAccount }),
  reviewPayoutRequest: (requestId: string, decision: 'approve' | 'reject') =>
    post<PayoutRequestRaw>(`/charity/payout-requests/${requestId}/review`, { decision }),
  recordPayout: (requestId: string, transactionCode: string) =>
    post<PayoutRequestRaw>(`/charity/payout-requests/${requestId}/record`, { transactionCode }),
  disputes: () => get<DisputeRaw[]>('/charity/disputes'),
  resolveDispute: (campaignId: string, payoutId: number, evidence: string) =>
    post(`/charity/campaigns/${campaignId}/payouts/${payoutId}/resolve`, { evidence }),
}
