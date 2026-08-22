import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  discoverLanWsEndpoint,
  listLanScanHosts,
  normalizeLanScanTargets
} from '../lanDiscovery'

type SocketPlan = {
  response?: unknown
  closeAfterResponse?: boolean
  open?: boolean
}

class FakeWebSocket {
  static plans = new Map<string, SocketPlan>()
  static instances: FakeWebSocket[] = []

  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  closed = false
  readonly url: string
  readonly sent: string[] = []

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
    const plan = FakeWebSocket.plans.get(new URL(url).hostname) || {}
    if (plan.open !== false) {
      queueMicrotask(() => {
        if (!this.closed) this.onopen?.(new Event('open'))
      })
    }
  }

  send(raw: string) {
    this.sent.push(raw)
    const plan = FakeWebSocket.plans.get(new URL(this.url).hostname) || {}
    if (plan.response === undefined) return
    queueMicrotask(() => {
      if (this.closed) return
      this.onmessage?.({ data: JSON.stringify(plan.response) } as MessageEvent)
      if (plan.closeAfterResponse) this.close()
    })
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.onclose?.({ code: 1000 } as CloseEvent)
  }
}

function targets(...hosts: string[]) {
  return normalizeLanScanTargets({
    networks: [{
      name: 'wlan0',
      address: '192.168.2.199',
      netmask: '255.255.255.0',
      prefixLength: 24,
      scanPrefix: 30,
      hosts
    }],
    hosts
  })
}

describe('LAN WsCheat discovery', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    FakeWebSocket.plans.clear()
    FakeWebSocket.instances.length = 0
  })

  it('normalizes bounded IPv4 scan targets and removes duplicates', () => {
    const normalized = normalizeLanScanTargets({
      networks: [
        {
          name: 'wlan0',
          address: '192.168.2.199',
          netmask: '255.255.255.0',
          prefixLength: 24,
          scanPrefix: 24,
          hosts: ['192.168.2.199', '192.168.2.200', 'not-an-ip', '192.168.2.200']
        },
        { address: 'invalid', scanPrefix: 24, hosts: ['192.168.2.201'] }
      ],
      hosts: ['192.168.2.200', '192.168.2.201', '999.1.1.1']
    })

    expect(normalized.networks).toHaveLength(1)
    expect(listLanScanHosts(normalized)).toEqual([
      '192.168.2.199',
      '192.168.2.200',
      '192.168.2.201'
    ])
  })

  it('skips unrelated WebSocket services and accepts a WsCheat handshake', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    FakeWebSocket.plans.set('192.168.2.199', {
      response: { event: 'other_service' },
      closeAfterResponse: true
    })
    FakeWebSocket.plans.set('192.168.2.200', {
      response: { event: 'connected', data: { mod_build_id: 'test' } }
    })

    const progress: number[] = []
    const found = await discoverLanWsEndpoint(targets('192.168.2.199', '192.168.2.200'), {
      concurrency: 1,
      timeoutMs: 50,
      onProgress: value => progress.push(value.scanned)
    })

    expect(found).toBe('192.168.2.200')
    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[0].sent).toEqual([JSON.stringify({ cmd: 'compat_probe' })])
    expect(progress).toEqual([0, 1, 2])
  })

  it('accepts a successful compat probe and closes the probe after cancellation', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    FakeWebSocket.plans.set('192.168.2.199', {
      response: { cmd: 'compat_probe', status: 'ok', data: {} }
    })

    await expect(discoverLanWsEndpoint(targets('192.168.2.199'), { timeoutMs: 50 }))
      .resolves.toBe('192.168.2.199')

    FakeWebSocket.plans.clear()
    FakeWebSocket.instances.length = 0
    const controller = new AbortController()
    const pending = discoverLanWsEndpoint(targets('192.168.2.199'), {
      signal: controller.signal,
      timeoutMs: 500
    })
    await new Promise(resolve => setTimeout(resolve, 0))
    controller.abort()

    await expect(pending).resolves.toBeNull()
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(FakeWebSocket.instances[0].closed).toBe(true)
  })
})
