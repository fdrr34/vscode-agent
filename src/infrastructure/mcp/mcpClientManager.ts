import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { IMcpClientManager } from '../../domain/interfaces';
import type { McpServerConfig, McpServerStatus, McpToolInfo } from '../../shared/protocol';

interface JsonRpcResponse { jsonrpc: '2.0'; id?: number | string; result?: unknown; error?: { code: number; message: string }; }

class StdioMcpConnection {
  private child?: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private buffer = '';
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  public constructor(private readonly config: McpServerConfig) {}

  public async connect(): Promise<void> {
    if (!this.config.command) throw new Error('Missing command for stdio MCP server.');
    this.child = spawn(this.config.command, this.config.args ?? [], { env: { ...process.env, ...(this.config.env ?? {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (c: Buffer) => { this.buffer += c.toString('utf-8'); this.drain(); });
    this.child.on('exit', () => { for (const p of this.pending.values()) p.reject(new Error(`MCP "${this.config.name}" exited.`)); this.pending.clear(); });
    await this.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'forge-code-agent', version: '1.1.0' } });
    this.notify('notifications/initialized', {});
  }

  public async request(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (!this.child || this.child.killed) throw new Error('MCP stdio process not running.');
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`MCP "${method}" timed out.`)); }, 20000);
      this.pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
      this.child!.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params: params ?? {} })}\n`);
    });
  }
  public notify(method: string, params?: Record<string, unknown>): void {
    if (this.child && !this.child.killed) this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: params ?? {} })}\n`);
  }
  public dispose(): void { if (this.child && !this.child.killed) this.child.kill('SIGTERM'); this.child = undefined; }

  private drain(): void {
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('{')) continue;
      try {
        const msg = JSON.parse(line) as JsonRpcResponse;
        if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
          const entry = this.pending.get(msg.id)!; this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(msg.error.message)); else entry.resolve(msg.result);
        }
      } catch { /* ignore */ }
    }
  }
}

class HttpMcpConnection {
  private nextId = 1;
  private sessionId?: string;
  public constructor(private readonly config: McpServerConfig) {}

  public async connect(): Promise<void> {
    if (!this.config.url) throw new Error('Missing URL for HTTP MCP server.');
    await this.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'forge-code-agent', version: '1.1.0' } });
  }

  public async request(method: string, params?: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(this.config.headers ?? {}) };
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    const res = await fetch(this.config.url!, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params: params ?? {} }), signal });
    const sid = res.headers.get('mcp-session-id'); if (sid) this.sessionId = sid;
    if (!res.ok) throw new Error(`HTTP MCP error (${res.status})`);
    const raw = await res.text();
    let rpc: JsonRpcResponse;
    if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
      const dl = raw.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith('data:'));
      if (!dl) throw new Error('Empty SSE response from MCP server.');
      rpc = JSON.parse(dl.slice(5).trim()) as JsonRpcResponse;
    } else rpc = JSON.parse(raw) as JsonRpcResponse;
    if (rpc.error) throw new Error(rpc.error.message);
    return rpc.result;
  }
}

interface ActiveServer { config: McpServerConfig; stdio?: StdioMcpConnection; http?: HttpMcpConnection; tools: McpToolInfo[]; connected: boolean; error?: string; }

export class McpClientManager implements IMcpClientManager {
  private readonly servers = new Map<string, ActiveServer>();

  public async syncServers(configs: McpServerConfig[]): Promise<void> {
    await this.dispose();
    for (const cfg of configs) {
      const entry: ActiveServer = { config: cfg, tools: [], connected: false };
      this.servers.set(cfg.id, entry);
      if (!cfg.enabled) continue;
      try {
        const conn = cfg.transport === 'stdio' ? new StdioMcpConnection(cfg) : new HttpMcpConnection(cfg);
        await conn.connect();
        if (conn instanceof StdioMcpConnection) entry.stdio = conn; else entry.http = conn;
        entry.connected = true;
        const res = (await conn.request('tools/list', {})) as { tools?: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }> };
        const safePrefix = cfg.name.replace(/[^a-zA-Z0-9_]/g, '_');
        entry.tools = (res.tools ?? []).map((t) => ({
          serverId: cfg.id, serverName: cfg.name, name: t.name, qualifiedName: `mcp__${safePrefix}__${t.name}`,
          description: `[MCP: ${cfg.name}] ${t.description ?? ''}`.trim(), inputSchema: t.inputSchema ?? { type: 'object', properties: {} },
        }));
      } catch (err) { entry.connected = false; entry.error = (err as Error).message; }
    }
  }

  public getStatuses(): McpServerStatus[] {
    return Array.from(this.servers.values()).map((s) => ({ id: s.config.id, name: s.config.name, enabled: s.config.enabled, connected: s.connected, toolCount: s.tools.length, error: s.error }));
  }
  public getTools(): McpToolInfo[] {
    const all: McpToolInfo[] = [];
    for (const s of this.servers.values()) if (s.connected) all.push(...s.tools);
    return all;
  }
  public async callTool(serverId: string, toolName: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const s = this.servers.get(serverId);
    if (!s || !s.connected) throw new Error(`MCP server "${serverId}" is not connected.`);
    const res = (await (s.stdio ? s.stdio.request('tools/call', { name: toolName, arguments: args }) : s.http!.request('tools/call', { name: toolName, arguments: args }, signal))) as { content?: Array<{ text?: string }>; isError?: boolean };
    const text = (res?.content ?? []).map((c) => c.text ?? JSON.stringify(c)).join('\n');
    if (res?.isError) throw new Error(text || 'MCP tool error.');
    return text || '(empty MCP result)';
  }
  public async dispose(): Promise<void> { for (const s of this.servers.values()) s.stdio?.dispose(); this.servers.clear(); }
}
