declare module 'dexie' {
  export type Table<T, TKey = any> = {
    get(key: TKey): Promise<T | undefined>
    put(value: T): Promise<TKey>
    add(value: T): Promise<TKey>
    update(key: TKey, changes: Partial<T>): Promise<number>
    delete(key?: TKey): Promise<void>
    bulkPut(values: T[]): Promise<TKey[]>
    clear(): Promise<void>
    toArray(): Promise<T[]>
    count(): Promise<number>
    where(index: string): { equals(value: any): Table<T, TKey>; toArray(): Promise<T[]>; delete(): Promise<number> }
  }

  export default class Dexie {
    constructor(name: string)
    version(version: number): { stores(schema: Record<string, string>): void }
    transaction<T>(mode: string, tables: unknown, fn: () => Promise<T>): Promise<T>
  }
}

declare module 'dexie/dist/dexie.js' {
  export type Table<T, TKey = any> = {
    get(key: TKey): Promise<T | undefined>
    put(value: T): Promise<TKey>
    add(value: T): Promise<TKey>
    update(key: TKey, changes: Partial<T>): Promise<number>
    delete(key?: TKey): Promise<void>
    bulkPut(values: T[]): Promise<TKey[]>
    clear(): Promise<void>
    toArray(): Promise<T[]>
    count(): Promise<number>
    where(index: string): { equals(value: any): Table<T, TKey>; toArray(): Promise<T[]>; delete(): Promise<number> }
  }
  export default class Dexie {
    constructor(name: string)
    version(version: number): { stores(schema: Record<string, string>): void }
    transaction<T>(mode: string, tables: unknown, fn: () => Promise<T>): Promise<T>
  }
}
