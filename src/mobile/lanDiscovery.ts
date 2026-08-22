import type { LanScanNetwork, LanScanTargets } from '@/platform'

export interface LanScanProgress {
  scanned: number
  total: number
}

export interface LanDiscoveryOptions {
  signal?: AbortSignal
  concurrency?: number
  timeoutMs?: number
  onProgress?: (progress: LanScanProgress) => void
}

export function normalizeLanScanTargets(value: unknown): LanScanTargets {
  if (!isRecord(value)) return { networks: [], hosts: [] }

  const networks: LanScanNetwork[] = []
  if (Array.isArray(value.networks)) {
    for (const item of value.networks) {
      if (!isRecord(item)) continue
      const address = String(item.address || '').trim()
      const scanPrefix = Number(item.scanPrefix)
      if (!isIpv4(address) || !Number.isInteger(scanPrefix) || scanPrefix < 0 || scanPrefix > 32) continue
      const hosts = Array.isArray(item.hosts)
        ? item.hosts.map(host => String(host).trim()).filter(isIpv4)
        : []
      networks.push({
        name: String(item.name || ''),
        address,
        netmask: String(item.netmask || ''),
        prefixLength: Number.isInteger(Number(item.prefixLength)) ? Number(item.prefixLength) : scanPrefix,
        scanPrefix,
        hosts: Array.from(new Set(hosts))
      })
    }
  }

  const rawHosts = Array.isArray(value.hosts) ? value.hosts : []
  const hosts = rawHosts.map(host => String(host).trim()).filter(isIpv4)
  return {
    networks,
    hosts: Array.from(new Set([
      ...networks.map(network => network.address),
      ...networks.flatMap(network => network.hosts),
      ...hosts
    ]))
  }
}

export function listLanScanHosts(targets: LanScanTargets): string[] {
  return Array.from(new Set([
    ...targets.networks.map(network => network.address),
    ...targets.hosts
  ]))
}

/** Probes only hosts that answer with the WsCheat handshake or compat_probe. */
export async function discoverLanWsEndpoint(
  targets: LanScanTargets,
  options: LanDiscoveryOptions = {}
): Promise<string | null> {
  const hosts = listLanScanHosts(targets)
  const total = hosts.length
  let scanned = 0
  let nextIndex = 0
  let found: string | null = null
  const sockets = new Set<WebSocket>()
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 24, total || 1))
  const timeoutMs = Math.max(200, options.timeoutMs ?? 900)
  const signal = options.signal

  const report = () => options.onProgress?.({ scanned, total })
  const closeSockets = () => {
    for (const socket of sockets) {
      try { socket.close() } catch { /* ignore probe close failures */ }
    }
    sockets.clear()
  }
  const abort = () => closeSockets()
  signal?.addEventListener('abort', abort, { once: true })
  report()

  async function worker() {
    while (!found && !signal?.aborted && nextIndex < hosts.length) {
      const host = hosts[nextIndex++]
      const ok = await probeLanHost(host, sockets, signal, timeoutMs)
      scanned += 1
      report()
      if (ok && !found) {
        found = host
        closeSockets()
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()))
    return signal?.aborted ? null : found
  } finally {
    signal?.removeEventListener('abort', abort)
    closeSockets()
  }
}

function probeLanHost(
  host: string,
  sockets: Set<WebSocket>,
  signal: AbortSignal | undefined,
  timeoutMs: number
): Promise<boolean> {
  return new Promise(resolve => {
    let settled = false
    let socket: WebSocket | null = null
    let timer: ReturnType<typeof setTimeout>
    function onAbort() {
      finish(false)
    }
    function finish(ok: boolean) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (socket) sockets.delete(socket)
      try { socket?.close() } catch { /* ignore probe close failures */ }
      resolve(ok)
    }
    timer = setTimeout(() => finish(false), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })

    if (signal?.aborted) {
      finish(false)
      return
    }

    try {
      socket = new WebSocket(`ws://${host}:19826/`)
      sockets.add(socket)
    } catch {
      finish(false)
      return
    }

    socket.onopen = () => {
      if (signal?.aborted) {
        finish(false)
        return
      }
      try {
        socket?.send(JSON.stringify({ cmd: 'compat_probe' }))
      } catch {
        finish(false)
      }
    }
    socket.onmessage = async event => {
      try {
        const parsed = JSON.parse(await normalizeMessage(event.data)) as Record<string, unknown>
        if (parsed.event === 'connected'
          || (parsed.cmd === 'compat_probe' && parsed.status === 'ok')) finish(true)
      } catch {
        // Ignore unrelated or malformed services until the probe times out.
      }
    }
    socket.onerror = () => finish(false)
    socket.onclose = () => finish(false)
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isIpv4(value: string): boolean {
  const parts = value.split('.').map(part => Number(part))
  return parts.length === 4 && parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255)
}

async function normalizeMessage(data: unknown): Promise<string> {
  if (typeof data === 'string') return data
  if (data instanceof Blob) return data.text()
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data)
  if (ArrayBuffer.isView(data)) return new TextDecoder().decode(data as ArrayBufferView)
  return String(data)
}
