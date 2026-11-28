import { axiosBase } from '@/config/axiosBase'
import type { CampaignRaw, PayoutRaw, PublishedListRaw, RelayResultRaw } from '@/types/charity/charity.raw'

export const charityApi = {
  campaigns: async () => (await axiosBase.get<CampaignRaw[]>('/charity/campaigns')).data,
  publishedLists: async () => (await axiosBase.get<PublishedListRaw[]>('/charity/published-lists')).data,
  payouts: async (campaignId: string) =>
    (await axiosBase.get<PayoutRaw[]>(`/charity/campaigns/${campaignId}/payouts`)).data,
  relayAnswer: async (body: { campaignId: string; payoutId: number; answer: string; calldata: string }) =>
    (await axiosBase.post<RelayResultRaw>('/charity/relay/answers', body)).data,
}
