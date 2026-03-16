import { zValidator } from '@hono/zod-validator';
import type { ZodSchema } from 'zod';

type Target = 'json' | 'param' | 'query';

export function validate<T extends ZodSchema>(target: Target, schema: T) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      const path = firstIssue.path.length > 0 ? `${firstIssue.path.join('.')}: ` : '';
      return c.json({
        success: false,
        error: { message: `${path}${firstIssue.message}` },
      }, 400);
    }
  });
}
