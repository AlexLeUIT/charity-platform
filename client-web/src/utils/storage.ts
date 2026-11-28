const UNIVERSITY_ID_KEY = 'tadmv.client.universityId'

// Nhớ mã trường cho lần đăng nhập sau. Không lưu được thì thôi — không ảnh hưởng đăng nhập.
export function getRememberedUniversityId(): string {
  try {
    return localStorage.getItem(UNIVERSITY_ID_KEY) ?? ''
  } catch {
    return ''
  }
}

export function rememberUniversityId(universityId: string): void {
  try {
    localStorage.setItem(UNIVERSITY_ID_KEY, universityId)
  } catch {
    // trình duyệt chặn lưu trữ — bỏ qua
  }
}
