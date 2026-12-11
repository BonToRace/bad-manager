export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

export interface Env {
  DB: D1Database;
}

export interface PagesContext<P extends string = string> {
  request: Request;
  env: Env;
  params: Record<P, string>;
}

export type PagesFunction<P extends string = string> = (
  context: PagesContext<P>,
) => Promise<Response> | Response;
