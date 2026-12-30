export type Role = 'ADMIN' | 'GURU_PIKET' | 'GURU_MAPEL' | 'WALI_KELAS' | 'KEPALA_SEKOLAH' | 'TENAGA_ADMIN'
export type TeacherStatus = 'AKTIF' | 'NONAKTIF'
export type Operation = 'CREATE' | 'UPDATE' | 'DELETE'
export type OutboxStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'RETRY' | 'FAILED' | 'CONFLICT'

export interface School {
  id: string
  name: string
  code: string
  city: string
  activePeriod: string
}

export interface User {
  id: string
  schoolId: string
  email: string
  name: string
  roles: Role[]
}

export interface Session {
  sessionId: string
  token?: string
  schoolId: string
  user: User
  expiresAt: number
  authMode: 'development' | 'apps-script'
}

export interface Teacher {
  id: string
  schoolId: string
  name: string
  employeeNumber: string
  subjects: string[]
  status: TeacherStatus
  rev: number
  updatedAt?: string
  updatedBy?: string
}

export interface DashboardSummary {
  teachers: number
  students: number
  classes: number
  pendingTransactions: number
  lastSyncAt?: string
}

export interface RevisionMeta {
  key: string
  schoolId: string
  dataset: string
  revision: number
  checkedAt: string
}

export interface OutboxItem {
  transactionId: string
  schoolId: string
  userId: string
  entityType: 'TEACHER' | 'STUDENT' | 'CLASS' | 'SUBJECT'
  entityId: string
  operation: Operation
  payload: Teacher | null
  baseRevision: number
  createdAt: string
  retryCount: number
  nextAttemptAt?: string
  status: OutboxStatus
  lastError?: string
  fingerprint: string
}

export interface SyncMeta {
  key: string
  schoolId: string
  userId: string
  lastSyncAt?: string
  lastServerCheckAt?: string
  summary?: DashboardSummary
}

export interface ApiError {
  code: string
  message: string
  retryable?: boolean
}

export interface HealthStatus {
  status: 'ok'
  service: string
  serverTime: string
}

export interface ApiResponse<T> {
  ok: boolean
  apiVersion: number
  data?: T
  error?: ApiError
}

export interface BootstrapData {
  school: School
  summary: DashboardSummary
  revisions: RevisionMeta[]
  teachers: Teacher[]
}

export interface SyncAcknowledgement {
  transactionId: string
  serverRevision: number
  alreadyApplied: boolean
  teacher?: Teacher | null
}

export interface SyncResult {
  acknowledgements: SyncAcknowledgement[]
  teachers: Teacher[]
  serverRevision: number
}

export interface LoginInput {
  schoolId: string
  email: string
  password: string
}

export interface ApiClient {
  health(): Promise<ApiResponse<HealthStatus>>
  login(input: LoginInput): Promise<ApiResponse<Session>>
  validateSession(session: Session): Promise<ApiResponse<User>>
  bootstrap(session: Session): Promise<ApiResponse<BootstrapData>>
  getTeachers(session: Session): Promise<ApiResponse<{ teachers: Teacher[]; revision: number }>>
  submitOutbox(session: Session, items: OutboxItem[]): Promise<ApiResponse<SyncResult>>
  logout(session: Session): Promise<ApiResponse<null>>
}
