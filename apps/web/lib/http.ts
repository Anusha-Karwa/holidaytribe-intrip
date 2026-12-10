import { ZodError, type ZodType } from 'zod';
import type { ApiError } from '@ht/shared';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, code = 'bad_request') => new HttpError(400, code, msg);
export const unauthorized = (msg = 'Please sign in again.') => new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = 'You don’t have access to this.', code = 'forbidden') =>
  new HttpError(403, code, msg);
export const notFound = (msg = 'Not found.') => new HttpError(404, 'not_found', msg);

export function json<T>(data: T, init?: ResponseInit): Response {
  return Response.json(data, init);
}

function errorResponse(status: number, code: string, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status });
}

/** Wrap a route handler: typed errors → JSON, zod errors → 400, everything else → generic 500 (no stack traces). */
export function route<Ctx = unknown>(fn: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return errorResponse(err.status, err.code, err.message);
      if (err instanceof ZodError) {
        const first = err.issues[0];
        return errorResponse(
          400,
          'invalid_input',
          first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Invalid input.',
        );
      }
      console.error('[api] unhandled error', err);
      return errorResponse(
        500,
        'internal',
        'Something went wrong on our side. Please try again, or talk to a person.',
      );
    }
  };
}

export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest('Request body must be JSON.');
  }
  return schema.parse(body);
}

/** Next 15+ passes params as a Promise. */
export type Params<P extends Record<string, string>> = { params: Promise<P> };
