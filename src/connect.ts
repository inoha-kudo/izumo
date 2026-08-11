import type { Context, Handler } from 'hono';

export const connect = (name: string | ((c: Context) => string)): Handler => {
    return async (c) => {
        if (c.req.header('Upgrade') !== 'websocket') {
            return c.body(null, 426);
        }

        const serverName = typeof name === 'string' ? name : name(c);
        const server = c.env.IZUMO.getByName(serverName);
        const res = await server.fetch(c.req.raw);

        return new Response(res.body, res);
    };
};
