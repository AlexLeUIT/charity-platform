import { CharityPayoutRequest } from '../models/charityPayoutRequest.model';

export const create = (data: any) => CharityPayoutRequest.create(data);

export const findById = (id: string) => CharityPayoutRequest.findById(id);

export const findOne = (filter: any) => CharityPayoutRequest.findOne(filter);

export const find = (filter: any) => CharityPayoutRequest.find(filter);

export const updateOne = (filter: any, update: any) => CharityPayoutRequest.updateOne(filter, update);
