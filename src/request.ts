import type { Context, MiddlewareHandler } from 'hono';
import { cloneRawRequest } from 'hono/request';

export const request = (
    name: string | ((c: Context) => string),
): MiddlewareHandler => {
    return async (c, next) => {
        if (c.get('connection')) {
            return next();
        }

        const serverName = typeof name === 'string' ? name : name(c);
        const server = c.env.IZUMO.getByName(serverName);
        const res = await server.fetch(
            c.req.raw.bodyUsed ? await cloneRawRequest(c.req) : c.req.raw,
            { cf: c.req.raw.cf },
        );

        return new Response(res.body, res);
    };
};
