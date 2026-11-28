import { CharityMember } from '../models/charityMember.model';

export const create = (data: any) => CharityMember.create(data);

export const findById = (id: string) => CharityMember.findById(id);

export const findOne = (filter: any) => CharityMember.findOne(filter);

export const find = (filter: any) => CharityMember.find(filter);

export const updateOne = (filter: any, update: any) => CharityMember.updateOne(filter, update);
