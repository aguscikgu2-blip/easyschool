import Dexie, { type Table } from 'dexie/dist/dexie.js'
import type { OutboxItem, RevisionMeta, School, SyncMeta, Teacher, User } from '../../types/domain'

export class EasySchoolDatabase extends Dexie {
  schools!: Table<School, string>
  users!: Table<User, string>
  teachers!: Table<Teacher, [string, string]>
  revisions!: Table<RevisionMeta, string>
  outbox!: Table<OutboxItem, string>
  syncMeta!: Table<SyncMeta, string>

  constructor() {
    super('easyschool-local')
    this.version(1).stores({
      schools: 'id',
      users: 'id, schoolId',
      teachers: '[schoolId+id], schoolId, status, name, updatedAt',
      revisions: 'key, schoolId, dataset',
      outbox: 'transactionId, [schoolId+status], schoolId, userId, createdAt, nextAttemptAt',
      syncMeta: 'key, [schoolId+userId]',
    })
    // Version 2 is intentionally schema-compatible. It records the cached
    // dashboard summary in SyncMeta without touching existing IndexedDB data.
    this.version(2).stores({
      schools: 'id',
      users: 'id, schoolId',
      teachers: '[schoolId+id], schoolId, status, name, updatedAt',
      revisions: 'key, schoolId, dataset',
      outbox: 'transactionId, [schoolId+status], schoolId, userId, createdAt, nextAttemptAt',
      syncMeta: 'key, [schoolId+userId]',
    })
  }
}

export const db = new EasySchoolDatabase()

export const scopedTeachers = (schoolId: string) => db.teachers.where('schoolId').equals(schoolId)

export async function clearSchoolSessionData(schoolId: string, userId: string): Promise<void> {
  await db.transaction('rw', [db.users, db.teachers, db.revisions, db.syncMeta], async () => {
    await db.users.where('schoolId').equals(schoolId).delete()
    await db.teachers.where('schoolId').equals(schoolId).delete()
    await db.revisions.where('schoolId').equals(schoolId).delete()
    await db.syncMeta.where('[schoolId+userId]').equals([schoolId, userId]).delete()
  })
}
