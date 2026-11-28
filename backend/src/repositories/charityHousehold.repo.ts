import { CharityHousehold } from '../models/charityHousehold.model';

export const create = (data: any) => CharityHousehold.create(data);

export const findById = (id: string) => CharityHousehold.findById(id);

export const findOne = (filter: any) => CharityHousehold.findOne(filter);

export const find = (filter: any) => CharityHousehold.find(filter);

export const updateOne = (filter: any, update: any) => CharityHousehold.updateOne(filter, update);

export const updateMany = (filter: any, update: any) => CharityHousehold.updateMany(filter, update);
