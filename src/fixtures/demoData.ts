import type { DashboardSummary, School, Teacher, User } from '../types/domain'

export const demoSchools: School[] = [
  { id: 'school-a', name: 'SMP Nusantara 01', code: 'NUSA01', city: 'Bengkalis', activePeriod: '2026/2027 · Ganjil' },
  { id: 'school-b', name: 'SMP Harapan 02', code: 'HARAP02', city: 'Dumai', activePeriod: '2026/2027 · Ganjil' },
]

export const demoUsers: Array<User & { password: string }> = [
  { id: 'user-admin-a', schoolId: 'school-a', email: 'admin@demo.local', password: 'admin123', name: 'Aulia Rahman', roles: ['ADMIN'] },
  { id: 'user-piket-a', schoolId: 'school-a', email: 'piket@demo.local', password: 'piket123', name: 'Bima Saputra', roles: ['GURU_PIKET'] },
  { id: 'user-guru-a', schoolId: 'school-a', email: 'guru@demo.local', password: 'guru123', name: 'Citra Lestari', roles: ['GURU_MAPEL'] },
  { id: 'user-admin-b', schoolId: 'school-b', email: 'admin@harapan.local', password: 'admin123', name: 'Dina Pratiwi', roles: ['ADMIN'] },
]

export const demoTeachers: Teacher[] = [
  { id: 'GR001', schoolId: 'school-a', name: 'Citra Lestari', employeeNumber: '19870001', subjects: ['Bahasa Indonesia'], status: 'AKTIF', rev: 1 },
  { id: 'GR002', schoolId: 'school-a', name: 'Dedi Kurniawan', employeeNumber: '19870002', subjects: ['Matematika'], status: 'AKTIF', rev: 1 },
  { id: 'GR003', schoolId: 'school-a', name: 'Erna Wati', employeeNumber: '19870003', subjects: ['IPA'], status: 'NONAKTIF', rev: 1 },
  { id: 'GR101', schoolId: 'school-b', name: 'Fajar Hidayat', employeeNumber: '19880001', subjects: ['IPS'], status: 'AKTIF', rev: 1 },
]

export function schoolFor(schoolId: string): School {
  return demoSchools.find((school) => school.id === schoolId) ?? demoSchools[0]
}

export function summaryFor(schoolId: string, pendingTransactions = 0): DashboardSummary {
  return {
    teachers: demoTeachers.filter((teacher) => teacher.schoolId === schoolId).length,
    students: schoolId === 'school-a' ? 348 : 214,
    classes: schoolId === 'school-a' ? 12 : 8,
    pendingTransactions,
  }
}
