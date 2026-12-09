/**
 * FXServer RCON client (UDP), used as a fallback when the bridge is down,
 * for example to run `ensure fivem-mcp-bridge`.
 *
 * Packet format (Quake-style, used by FXServer):
 *   request:  0xFF 0xFF 0xFF 0xFF "rcon <password> <command>"
 *   response: 0xFF 0xFF 0xFF 0xFF "print <output>"  (possibly several packets)
 * RCON is disabled unless `rcon_password` is set on the server.
 */
import { createSocket } from 'node:dgram';
import { FivemMcpError } from '../errors.js';

const HEADER = Buffer.from([0xff, 0xff, 0xff, 0xff]);

export interface RconOptions {
  host: string;
  port: number;
  password: string | undefined;
}

/** Builds an RCON request packet. Exported for tests. */
export function encodeRconRequest(password: string, command: string): Buffer {
  return Buffer.concat([HEADER, Buffer.from(`rcon ${password} ${command}`, 'utf8')]);
}

/** Extracts the text of one RCON response packet. Exported for tests. */
export function decodeRconResponse(packet: Buffer): string {
  let body = packet.subarray(0, 4).equals(HEADER) ? packet.subarray(4) : packet;
  const text = body.toString('utf8');
  if (text.startsWith('print ')) body = body.subarray(6);
  else if (text.startsWith('print\n')) body = body.subarray(6);
  return body.toString('utf8');
}

export class RconClient {
  constructor(private readonly opts: RconOptions) {}

  get enabled(): boolean {
    return Boolean(this.opts.password);
  }

  /**
   * Sends a command and collects every response packet until the server stays
   * quiet for `quietMs` (or `timeoutMs` is reached).
   */
  async send(command: string, timeoutMs = 3000, quietMs = 300): Promise<string> {
    const password = this.opts.password;
    if (!password) {
      throw new FivemMcpError(
        'RCON is not configured (FIVEM_RCON_PASSWORD is empty).',
        'RCON_DISABLED',
        'Set `rcon_password "<password>"` in server.cfg and the same value in FIVEM_RCON_PASSWORD, or use the bridge instead.',
      );
    }
    if (/[\r\n]/.test(command)) {
      throw new FivemMcpError('RCON commands must be a single line.', 'RCON_BAD_COMMAND');
    }

    const socket = createSocket(this.opts.host.includes(':') ? 'udp6' : 'udp4');
    const chunks: string[] = [];

    return new Promise<string>((resolve, reject) => {
      let quietTimer: NodeJS.Timeout | undefined;
      const finish = (err?: Error) => {
        clearTimeout(hardTimer);
        if (quietTimer) clearTimeout(quietTimer);
        socket.close();
        if (err) reject(err);
        else resolve(chunks.join(''));
      };
      const hardTimer = setTimeout(() => {
        if (chunks.length > 0) finish();
        else
          finish(
            new FivemMcpError(
              `No RCON answer from ${this.opts.host}:${this.opts.port}.`,
              'RCON_TIMEOUT',
              'Check that the server is running, that rcon_password is set in server.cfg and matches FIVEM_RCON_PASSWORD.',
            ),
          );
      }, timeoutMs);

      socket.on('message', (msg) => {
        chunks.push(decodeRconResponse(msg));
        if (quietTimer) clearTimeout(quietTimer);
        quietTimer = setTimeout(() => finish(), quietMs);
      });
      socket.on('error', (err) => finish(new FivemMcpError(`RCON socket error: ${err.message}`, 'RCON_ERROR')));
      socket.send(encodeRconRequest(password, command), this.opts.port, this.opts.host, (err) => {
        if (err) finish(new FivemMcpError(`RCON send failed: ${err.message}`, 'RCON_ERROR'));
      });
    }).then((out) => {
      if (/^Invalid password/i.test(out.trim())) {
        throw new FivemMcpError('RCON password rejected by the server.', 'RCON_BAD_PASSWORD', 'FIVEM_RCON_PASSWORD must match rcon_password in server.cfg.');
      }
      return out;
    });
  }
}
