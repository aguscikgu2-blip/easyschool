const configuredMode = import.meta.env.VITE_API_MODE
const apiMode: 'mock' | 'apps-script' = configuredMode === 'mock' || (!configuredMode && import.meta.env.DEV) ? 'mock' : 'apps-script'

export const appConfig = {
  apiMode,
  appsScriptUrl: (import.meta.env.VITE_APPS_SCRIPT_URL ?? '').trim(),
  basePath: import.meta.env.BASE_URL,
  version: '0.1.4-dev',
  schemaVersion: 1,
}

export const isMockMode = appConfig.apiMode === 'mock'
