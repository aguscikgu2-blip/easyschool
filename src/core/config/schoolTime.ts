const SCHOOL_TIME_ZONE = 'Asia/Jakarta'

export function formatSchoolDate(value: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: SCHOOL_TIME_ZONE,
    }).format(value)
  } catch {
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(value)
  }
}

export function formatSchoolTime(value: Date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: SCHOOL_TIME_ZONE }).format(value)
}

export { SCHOOL_TIME_ZONE }
