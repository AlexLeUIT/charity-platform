import { BrowserProvider, Wallet, type Eip1193Provider } from 'ethers'

declare global {
  interface Window {
    ethereum?: Eip1193Provider
  }
}

export type WalletSource = 'new' | 'metamask'

export function hasMetaMask(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ethereum)
}

// Ví tạo mới: khoá riêng sinh trong trình duyệt, chỉ nằm trong tệp sao lưu.
// MetaMask: khoá riêng nằm trong MetaMask, trang chỉ nhận địa chỉ và chữ ký.
export async function obtainWallet(source: WalletSource): Promise<{ address: string; privateKey: string | null }> {
  if (source === 'new') {
    const wallet = Wallet.createRandom()
    return { address: wallet.address, privateKey: wallet.privateKey }
  }
  if (!window.ethereum) throw new Error('MetaMask was not found in this browser')
  const provider = new BrowserProvider(window.ethereum)
  await provider.send('eth_requestAccounts', [])
  const signer = await provider.getSigner()
  return { address: await signer.getAddress(), privateKey: null }
}

// Ký kiểu EIP-191 (`personal_sign`) — giống nhau ở cả hai đường.
export async function signOwnershipMessage(message: string, address: string, privateKey: string | null): Promise<string> {
  if (privateKey) return new Wallet(privateKey).signMessage(message)
  if (!window.ethereum) throw new Error('MetaMask was not found in this browser')
  const signer = await new BrowserProvider(window.ethereum).getSigner(address)
  return signer.signMessage(message)
}
