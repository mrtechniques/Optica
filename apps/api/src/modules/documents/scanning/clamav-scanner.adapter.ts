import { Injectable, Logger } from '@nestjs/common';
import * as net from 'node:net';
import { Readable } from 'node:stream';
import type {
  IMalwareScannerAdapter,
  MalwareScanOutcome,
} from '../storage/interfaces/storage.types';
import { StorageConfigService } from '../storage/storage-config.service';
import type { ClamavScanResponse } from './malware-scan.types';

const CLAMD_CHUNK_SIZE = 64 * 1024;

/**
 * Production ClamAV daemon (clamd) adapter using the documented TCP INSTREAM protocol.
 * Streams file chunks over a bounded socket without buffering entire files in memory.
 */
@Injectable()
export class ClamavScannerAdapter implements IMalwareScannerAdapter {
  readonly scannerName = 'clamav';
  private readonly logger = new Logger(ClamavScannerAdapter.name);

  constructor(private readonly storageConfig: StorageConfigService) {}

  isConfigured(): boolean {
    return this.storageConfig.getScannerProvider() === 'clamav';
  }

  async ping(): Promise<boolean> {
    const cfg = this.storageConfig.getClamavConfig();
    try {
      const response = await this.sendSimpleCommand(
        cfg.host,
        cfg.port,
        cfg.connectTimeoutMs,
        'zPING\0',
      );
      return response.replace(/\0/g, '').trim() === 'PONG';
    } catch {
      return false;
    }
  }

  async getEngineVersion(): Promise<string | undefined> {
    const cfg = this.storageConfig.getClamavConfig();
    try {
      const response = await this.sendSimpleCommand(
        cfg.host,
        cfg.port,
        cfg.connectTimeoutMs,
        'zVERSION\0',
      );
      const trimmed = response.replace(/\0/g, '').trim();
      return trimmed.length > 0 ? trimmed.slice(0, 120) : undefined;
    } catch {
      return undefined;
    }
  }

  async scanStream(stream: Readable): Promise<MalwareScanOutcome> {
    const res = await this.scanStreamDetailed(stream);
    if (res.verdict === 'CLEAN') {
      return {
        scanStatus: 'CLEAN',
        message: res.message,
        scannedAt: res.scannedAt,
      };
    }
    if (res.verdict === 'INFECTED') {
      return {
        scanStatus: 'INFECTED',
        message: res.message,
        scannedAt: res.scannedAt,
      };
    }
    return {
      scanStatus: 'FAILED',
      message: res.message,
      scannedAt: res.scannedAt,
    };
  }

  async scanStreamDetailed(
    stream: Readable,
    signal?: AbortSignal,
  ): Promise<ClamavScanResponse> {
    const cfg = this.storageConfig.getClamavConfig();
    const scannedAt = new Date();

    try {
      const rawReply = await this.executeInstream(stream, cfg, signal);
      const parsed = this.parseInstreamReply(rawReply);
      const engineVersion =
        parsed.verdict !== 'SCAN_ERROR'
          ? await this.getEngineVersion()
          : undefined;
      return {
        ...parsed,
        engineVersion,
        scannedAt,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ClamAV scan communication error';
      this.logger.warn(`ClamAV scan failed: ${msg}`);
      return {
        verdict: 'SCAN_ERROR',
        message: msg.slice(0, 500),
        scannedAt,
      };
    }
  }

  parseInstreamReply(rawReply: string): {
    verdict: 'CLEAN' | 'INFECTED' | 'SCAN_ERROR';
    signature?: string;
    message: string;
  } {
    const normalized = rawReply.replace(/\0/g, '').trim();
    if (!normalized) {
      return {
        verdict: 'SCAN_ERROR',
        message: 'Empty response from ClamAV daemon',
      };
    }

    if (/^stream:\s*OK$/i.test(normalized)) {
      return {
        verdict: 'CLEAN',
        message: 'ClamAV scan clean',
      };
    }

    const foundMatch = normalized.match(/^stream:\s*(.+?)\s+FOUND$/i);
    if (foundMatch) {
      const signature = foundMatch[1].trim().slice(0, 120);
      return {
        verdict: 'INFECTED',
        signature,
        message: `Malware detected: ${signature}`,
      };
    }

    if (/ERROR/i.test(normalized)) {
      return {
        verdict: 'SCAN_ERROR',
        message: normalized.slice(0, 500),
      };
    }

    return {
      verdict: 'SCAN_ERROR',
      message: `Unexpected ClamAV response: ${normalized.slice(0, 200)}`,
    };
  }

  private sendSimpleCommand(
    host: string,
    port: number,
    timeoutMs: number,
    command: string,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = new net.Socket();
      let settled = false;
      const chunks: Buffer[] = [];

      const finish = (err?: Error, result?: string) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (err) reject(err);
        else resolve(result ?? '');
      };

      socket.setTimeout(timeoutMs, () => {
        finish(new Error('ClamAV command timed out'));
      });
      socket.once('error', (err) => finish(err));
      socket.on('data', (chunk) => chunks.push(chunk));
      socket.once('end', () => {
        finish(undefined, Buffer.concat(chunks).toString('utf8'));
      });

      socket.connect(port, host, () => {
        socket.write(command);
      });
    });
  }

  private executeInstream(
    stream: Readable,
    cfg: {
      host: string;
      port: number;
      connectTimeoutMs: number;
      scanTimeoutMs: number;
      maxStreamBytes: number;
    },
    signal?: AbortSignal,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('ClamAV scan aborted before start'));
        return;
      }

      const socket = new net.Socket();
      let settled = false;
      let connected = false;
      let totalBytes = 0;
      const replyChunks: Buffer[] = [];

      const onAbort = () => {
        finish(new Error('ClamAV scan aborted'));
      };

      const finish = (err?: Error, reply?: string) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        stream.destroy();
        socket.destroy();
        if (err) reject(err);
        else resolve(reply ?? '');
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      socket.setTimeout(cfg.connectTimeoutMs, () => {
        finish(
          new Error(
            connected
              ? 'ClamAV INSTREAM scan timed out'
              : 'ClamAV daemon connection timed out',
          ),
        );
      });

      socket.once('error', (err) => {
        finish(err);
      });

      socket.on('data', (chunk) => {
        replyChunks.push(chunk);
      });

      socket.once('end', () => {
        finish(undefined, Buffer.concat(replyChunks).toString('utf8'));
      });

      socket.connect(cfg.port, cfg.host, () => {
        connected = true;
        socket.setTimeout(cfg.scanTimeoutMs, () => {
          finish(new Error('ClamAV INSTREAM scan timed out'));
        });

        socket.write('zINSTREAM\0', (headerErr) => {
          if (headerErr) {
            finish(headerErr);
            return;
          }
          void this.pipeStreamToClamd(
            stream,
            socket,
            cfg.maxStreamBytes,
            (bytes) => {
              totalBytes = bytes;
            },
            () => totalBytes,
          ).catch((pipeErr) => {
            finish(
              pipeErr instanceof Error
                ? pipeErr
                : new Error('ClamAV stream pipe failed'),
            );
          });
        });
      });
    });
  }

  private async pipeStreamToClamd(
    stream: Readable,
    socket: net.Socket,
    maxStreamBytes: number,
    setTotalBytes: (n: number) => void,
    getTotalBytes: () => number,
  ): Promise<void> {
    const writeChunk = (buf: Buffer): Promise<void> =>
      new Promise((resolve, reject) => {
        if (socket.destroyed) {
          reject(new Error('ClamAV socket closed unexpectedly'));
          return;
        }
        const lenBuf = Buffer.allocUnsafe(4);
        lenBuf.writeUInt32BE(buf.length, 0);
        const frame = Buffer.concat([lenBuf, buf]);
        const ok = socket.write(frame, (err) => {
          if (err) reject(err);
        });
        if (ok) {
          resolve();
        } else {
          socket.once('drain', () => resolve());
        }
      });

    for await (const rawChunk of stream) {
      const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
      let offset = 0;
      while (offset < buf.length) {
        const slice = buf.subarray(
          offset,
          Math.min(offset + CLAMD_CHUNK_SIZE, buf.length),
        );
        const nextTotal = getTotalBytes() + slice.length;
        if (nextTotal > maxStreamBytes) {
          throw new Error(
            `Stream exceeds ClamAV max stream size (${maxStreamBytes} bytes)`,
          );
        }
        setTotalBytes(nextTotal);
        await writeChunk(slice);
        offset += slice.length;
      }
    }

    // Terminate INSTREAM with 4-byte zero length
    await new Promise<void>((resolve, reject) => {
      if (socket.destroyed) {
        reject(new Error('ClamAV socket closed before stream terminator'));
        return;
      }
      const zeroTerm = Buffer.alloc(4, 0);
      socket.write(zeroTerm, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
