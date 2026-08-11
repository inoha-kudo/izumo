import { DurableObject } from 'cloudflare:workers';

export type ConnectionEvent =
    | { type: 'CONNECT' }
    | { type: 'OPEN' }
    | { type: 'MESSAGE'; message: string | ArrayBuffer }
    | { type: 'CLOSE'; code: number; reason: string };

export abstract class Server extends DurableObject {
    protected abstract readonly dispatch: (
        ws: WebSocket,
        request: Request,
        event: ConnectionEvent,
    ) => Response | Promise<Response>;

    override async fetch(request: Request) {
        const id = crypto.randomUUID();
        const [client, server] = Object.values(new WebSocketPair());
        server.serializeAttachment({ id, url: request.url });

        const response = await this.dispatch(server, request, {
            type: 'CONNECT',
        });

        if (!response.ok) {
            return response;
        }

        await response.body?.cancel();

        this.ctx.acceptWebSocket(server, [id]);

        void this.#emit(server, { type: 'OPEN' });

        return new Response(null, {
            status: 101,
            headers: response.headers,
            webSocket: client,
        });
    }

    override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
        return this.#emit(ws, { type: 'MESSAGE', message });
    }

    override webSocketClose(ws: WebSocket, code: number, reason: string) {
        try {
            ws.close(code, reason);
        } catch {
            ws.close();
        }

        return this.#emit(ws, { type: 'CLOSE', code, reason });
    }

    override webSocketError(ws: WebSocket) {
        return this.#emit(ws, { type: 'CLOSE', code: 1006, reason: '' });
    }

    async #emit(ws: WebSocket, event: ConnectionEvent) {
        const request = new Request(ws.deserializeAttachment().url);
        const response = await this.dispatch(ws, request, event);

        await response.body?.cancel();
    }
}
