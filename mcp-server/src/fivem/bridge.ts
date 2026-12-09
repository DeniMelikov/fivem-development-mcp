/**
 * Client for the `fivem-mcp-bridge` resource.
 *
 * The bridge exposes one JSON-RPC-like endpoint through FiveM's SetHttpHandler:
 *   POST <bridgeUrl>/rpc   body: { "method": "...", "params": { ... } }
 *   header X-MCP-Key: <shared secret>
 * and answers { ok: true, result } or { ok: false, error: { code, message } }.
 *
 * FiveM serves resource HTTP handlers on the game port:
 *   http://127.0.0.1:30120/<resource name>/<path>
 */
import { FivemMcpError } from '../errors.js';

export interface BridgeOptions {
  url: string;
  key: string | undefined;
  timeoutMs: number;
}

interface RpcResponse<T> {
  ok: boolean;
  result?: T;
  error?: { code?: string; message?: string };
}

export class BridgeClient {
  constructor(private readonly opts: BridgeOptions) {}

  /** Base URL of the FXServer itself (e.g. http://127.0.0.1:30120). */
  get serverOrigin(): string {
    return new URL(this.opts.url).origin;
  }

  get url(): string {
    return this.opts.url;
  }

  /**
   * Calls a bridge method. `timeoutMs` overrides the default request timeout
   * (useful for calls that wait on the server, like a resource restart).
   */
  async call<T = unknown>(method: string, params: Record<string, unknown> = {}, timeoutMs?: number): Promise<T> {
    if (!this.opts.key) {
      throw new FivemMcpError(
        'No FiveM server is linked yet (no bridge key).',
        'BRIDGE_KEY_MISSING',
        'Ask the user to open the configuration page (http://127.0.0.1:2604 by default) and paste the path of their FiveM server folder, or to run `npx fivem-development-mcp setup`.',
      );
    }

    let res: Response;
    try {
      res = await fetch(`${this.opts.url}/rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-MCP-Key': this.opts.key },
        body: JSON.stringify({ method, params }),
        signal: AbortSignal.timeout(timeoutMs ?? this.opts.timeoutMs),
      });
    } catch (err) {
      throw this.networkError(err);
    }

    const text = await res.text();
    if (res.status === 401) {
      throw new FivemMcpError('The bridge rejected the shared key.', 'BRIDGE_UNAUTHORIZED', 'FIVEM_BRIDGE_KEY must match the bridge key (convar `mcp_bridge_key` or the resource file `bridge.key`). Re-run setup if unsure.');
    }
    if (res.status === 403) {
      throw new FivemMcpError(`The bridge refused the request: ${text}`, 'BRIDGE_FORBIDDEN', 'The bridge only accepts requests from 127.0.0.1 / ::1.');
    }
    if (res.status === 404 && !text.trim().startsWith('{')) {
      throw new FivemMcpError(
        'The FiveM server answered but the bridge resource is not started.',
        'BRIDGE_NOT_STARTED',
        'Add `ensure fivem-mcp-bridge` to server.cfg (or run `ensure fivem-mcp-bridge` in the server console), then retry. The server console shows why the bridge refused to start, if it did.',
      );
    }
    if (res.status === 429) {
      throw new FivemMcpError('The bridge is temporarily locked after too many bad keys.', 'BRIDGE_LOCKED', 'Wait one minute and check FIVEM_BRIDGE_KEY.');
    }

    let body: RpcResponse<T>;
    try {
      body = JSON.parse(text) as RpcResponse<T>;
    } catch {
      throw new FivemMcpError(`Unexpected answer from the bridge (HTTP ${res.status}): ${text.slice(0, 300)}`, 'BRIDGE_BAD_RESPONSE');
    }
    if (!body.ok) {
      throw new FivemMcpError(body.error?.message ?? 'Unknown bridge error', body.error?.code ?? 'BRIDGE_ERROR');
    }
    return body.result as T;
  }

  /** Reads FXServer's public `/info.json` (works without the bridge). */
  async serverInfo(): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetch(`${this.serverOrigin}/info.json`, { signal: AbortSignal.timeout(3000) });
    } catch (err) {
      throw this.networkError(err);
    }
    if (!res.ok) throw new FivemMcpError(`FXServer /info.json answered HTTP ${res.status}`, 'SERVER_BAD_RESPONSE');
    return (await res.json()) as Record<string, unknown>;
  }

  private networkError(err: unknown): FivemMcpError {
    const e = err as { name?: string; cause?: { code?: string } };
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      return new FivemMcpError(
        `The bridge did not answer in time (${this.opts.url}).`,
        'BRIDGE_TIMEOUT',
        'The server may be frozen or busy (a resource stuck in a loop?). Check the server console window.',
      );
    }
    const code = e.cause?.code;
    if (code === 'ECONNREFUSED' || code === 'ECONNRESET') {
      return new FivemMcpError(
        `The FiveM server is not reachable at ${this.serverOrigin}.`,
        'SERVER_OFFLINE',
        'Start FXServer (e.g. start.bat) and wait for it to finish loading, then retry.',
      );
    }
    return new FivemMcpError(`Network error while calling the bridge: ${String(err)}`, 'BRIDGE_UNREACHABLE');
  }
}
