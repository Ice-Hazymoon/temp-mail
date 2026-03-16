import { nanoid } from 'nanoid';

export function generateAddress(): string {
  return nanoid(10).toLowerCase();
}

export function getExpiresAt(hours: number = 24): string {
  const d = new Date();
  d.setHours(d.getHours() + hours);
  return d.toISOString();
}

export function isExpired(expiresAt: string): boolean {
  return new Date(expiresAt) < new Date();
}
