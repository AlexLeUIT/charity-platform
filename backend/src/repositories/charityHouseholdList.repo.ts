import { CharityHouseholdList } from '../models/charityHouseholdList.model';

export const create = (data: any) => CharityHouseholdList.create(data);

export const findById = (id: string) => CharityHouseholdList.findById(id);

export const findOne = (filter: any) => CharityHouseholdList.findOne(filter);

export const find = (filter: any) => CharityHouseholdList.find(filter);

export const updateOne = (filter: any, update: any) => CharityHouseholdList.updateOne(filter, update);
