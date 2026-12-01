const DEFAULT_MAILPIT_URL = "http://localhost:8025";

export function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} before running the end-to-end tests`);
  }
  return value;
}

export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? DEFAULT_MAILPIT_URL;
