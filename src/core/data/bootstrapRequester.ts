import { api } from '../api'
import type { ApiClient, ApiResponse, BootstrapData, Session } from '../../types/domain'

function requestKey(session: Session): string {
  return [session.sessionId, session.schoolId, session.user.id].join(':')
}

export class BootstrapRequester {
  private readonly inFlight = new Map<string, Promise<ApiResponse<BootstrapData>>>()

  constructor(private readonly client: ApiClient = api) {}

  request(session: Session): Promise<ApiResponse<BootstrapData>> {
    const key = requestKey(session)
    const existing = this.inFlight.get(key)
    if (existing) return existing

    const request = Promise.resolve().then(() => this.client.bootstrap(session))
    this.inFlight.set(key, request)
    request.then(() => {
      if (this.inFlight.get(key) === request) this.inFlight.delete(key)
    }, () => {
      if (this.inFlight.get(key) === request) this.inFlight.delete(key)
    })
    return request
  }
}

export const bootstrapRequester = new BootstrapRequester()
