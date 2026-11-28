import { WalletDeclaration } from '../models/walletDeclaration.model';

export const create = (data: any) => WalletDeclaration.create(data);

export const find = (filter: any) => WalletDeclaration.find(filter);

export const findOne = (filter: any) => WalletDeclaration.findOne(filter);
