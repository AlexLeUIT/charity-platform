import { CharityCampaign } from '../models/charityCampaign.model';

export const create = (data: any) => CharityCampaign.create(data);

export const findById = (id: string) => CharityCampaign.findById(id);

export const findOne = (filter: any) => CharityCampaign.findOne(filter);

export const find = (filter: any) => CharityCampaign.find(filter);

export const updateOne = (filter: any, update: any) => CharityCampaign.updateOne(filter, update);
