import { CharityParty } from '../models/charityParty.model';

export const create = (data: any) => CharityParty.create(data);

export const findById = (id: string) => CharityParty.findById(id);

export const findOne = (filter: any) => CharityParty.findOne(filter);

export const find = (filter: any) => CharityParty.find(filter);

export const updateOne = (filter: any, update: any) => CharityParty.updateOne(filter, update);
