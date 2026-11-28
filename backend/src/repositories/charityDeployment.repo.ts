import { CharityDeployment } from '../models/charityDeployment.model';

export const create = (data: any) => CharityDeployment.create(data);

export const findById = (id: string) => CharityDeployment.findById(id);

export const findOne = (filter: any) => CharityDeployment.findOne(filter);

export const find = (filter: any) => CharityDeployment.find(filter);

export const updateOne = (filter: any, update: any) => CharityDeployment.updateOne(filter, update);
