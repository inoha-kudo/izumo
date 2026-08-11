import { Hono } from 'hono';
import type { ConnectionEvent } from './server';
import { Server } from './server';

interface Connection extends Pick<WebSocket, 'send' | 'close'> {
    readonly id: string;
    get(id: string): Connection | undefined;
    all(): Connection[];
    state<T = unknown>(): T | undefined;
    setState<T>(state: T): void;
}

declare module 'hono' {
    interface ContextVariableMap {
        connection: Connection;
        storage: DurableObjectStorage;
    }
}

interface IzumoRequest extends Request {
    readonly connection: Connection;
    readonly storage: DurableObjectStorage;
}

export const connector = (app: Hono<any, any, any>) => {
    const target = new Hono({ getPath: app.getPath })
        .use(async (c, next) => {
            c.set('connection', (c.req.raw as IzumoRequest).connection);
            c.set('storage', (c.req.raw as IzumoRequest).storage);

            await next();
        })
        .route('/', app);

    return class extends Server {
        protected override readonly dispatch = (
            ws: WebSocket,
            request: Request,
            event: ConnectionEvent,
        ) => {
            const init: RequestInit = { method: 'POST' };

            switch (event.type) {
                case 'MESSAGE':
                    init.body = event.message;
                    break;
                case 'CLOSE':
                    init.headers = { 'Content-Type': 'application/json' };
                    init.body = JSON.stringify(event, ['code', 'reason']);
                    break;
            }

            return target.fetch(
                Object.defineProperties(new Request(request, init), {
                    method: { value: event.type },
                    connection: { value: this.#connection(ws) },
                    storage: { value: this.ctx.storage },
                }),
                this.env,
            );
        };

        protected readonly connections = (id?: string) => {
            return this.ctx
                .getWebSockets(id)
                .filter((ws) => ws.readyState === WebSocket.OPEN)
                .map(this.#connection);
        };

        readonly #connection = (ws: WebSocket): Connection => {
            const { id, url } = ws.deserializeAttachment();

            return {
                id,
                send: (...args) => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(...args);
                    }
                },
                close: (...args) => ws.close(...args),
                get: (id) => this.connections(id).find((c) => c.id === id),
                all: () => this.connections(),
                state: () => ws.deserializeAttachment().state,
                setState: (state) => ws.serializeAttachment({ id, url, state }),
            };
        };
    };
};
