import type { AxiosRequestConfig } from 'axios'
import { axiosBase } from './axiosBase'

// Gọi một route cần đăng nhập; cookie phiên đi kèm tự động.
export async function authFetcher<T = unknown>(path: string, options: AxiosRequestConfig = {}): Promise<T> {
  const response = await axiosBase.request<T>({ ...options, url: path })
  return response.data
}
