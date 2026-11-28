import { CharityDonationBatch } from '../models/charityDonationBatch.model';

export const create = (data: any) => CharityDonationBatch.create(data);

export const findById = (id: string) => CharityDonationBatch.findById(id);

export const findOne = (filter: any) => CharityDonationBatch.findOne(filter);

export const find = (filter: any) => CharityDonationBatch.find(filter);

export const updateOne = (filter: any, update: any) => CharityDonationBatch.updateOne(filter, update);
