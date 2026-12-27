import { appConfig, isMockMode } from '../config/env'
import { createAppsScriptApi } from './appsScriptApi'
import { mockApi } from './mockApi'

export const api = isMockMode ? mockApi : createAppsScriptApi(appConfig.appsScriptUrl)
