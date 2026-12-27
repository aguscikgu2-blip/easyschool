export const appConfig = {
  apiMode: (import.meta.env.VITE_API_MODE ?? (import.meta.env.DEV ? 'mock' : 'apps-script')) as 'mock' | 'apps-script',
  appsScriptUrl: (import.meta.env.VITE_APPS_SCRIPT_URL ?? '').trim(),
  basePath: import.meta.env.BASE_URL,
  version: '0.1.0-dev',
  schemaVersion: 1,
}

export const isMockMode = appConfig.apiMode === 'mock'
