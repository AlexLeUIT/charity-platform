import type { OpenPoolRaw, StudentOverviewRaw } from './student.raw'

export interface StudentOverviewEntity extends StudentOverviewRaw {
  // Pool còn khai ví được: chưa có suất, chưa có bản khai đang chờ / đã duyệt.
  declarablePools: OpenPoolRaw[]
  // poolId → tên chương trình, để các bảng hiện tên thay vì mã.
  programNames: Record<string, string>
  hasScholarshipReady: boolean
}
