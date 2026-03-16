import type { Context } from 'hono';

type StatusCode = 200 | 201 | 400 | 404 | 500;

export function ok<T>(c: Context, data: T, status: StatusCode = 200) {
  return c.json({ success: true, data }, status);
}

export function err(c: Context, message: string, status: StatusCode = 400) {
  return c.json({ success: false, error: { message } }, status);
}
