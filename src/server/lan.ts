import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

export function getLanIpv4Addresses(): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.internal) continue;
      if (entry.family === 'IPv4') {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}

export function getLanUrls(port: number): string[] {
  return getLanIpv4Addresses().map((address) => `http://${address}:${port}/`);
}

/** 169.254.0.0/16 is link-local: self-assigned and unreachable from a phone. */
export function isLinkLocal(address: string): boolean {
  return address.startsWith('169.254.');
}

/** RFC 1918 private ranges, the ones a home or office Wi-Fi hands out. */
export function isPrivateIPv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4) return false;
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [first, second] = parts;
  if (first === 10) return true;
  if (first === 192 && second === 168) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  return false;
}

/**
 * The address the OS would use for outgoing traffic. A UDP connect only asks the
 * routing table; no packet is sent and no server is contacted. Returns null when the
 * host has no default route, so the caller falls back to scanning the interfaces.
 */
function defaultRouteAddress(timeoutMs = 500): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    let settled = false;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // Already closed.
      }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    socket.on('error', () => finish(null));
    try {
      // RFC 5737 TEST-NET-3 address: never a real host, and nothing is transmitted.
      socket.connect(80, '203.0.113.1', () => {
        let address: string | null = null;
        try {
          address = socket.address().address;
        } catch {
          address = null;
        }
        finish(address);
      });
    } catch {
      finish(null);
    }
  });
}

/**
 * Best LAN address for the printed URL, the QR code and /api/info (B001):
 * skip link-local, prefer the interface of the default route, then any RFC 1918 range.
 */
export async function pickBestLanAddress(): Promise<string | null> {
  const all = getLanIpv4Addresses();
  const candidates = all.filter((address) => !isLinkLocal(address));
  if (candidates.length === 0) return all.length > 0 ? all[0] : null;

  const routed = await defaultRouteAddress();
  if (routed !== null && candidates.includes(routed)) return routed;

  return candidates.find(isPrivateIPv4) ?? candidates[0];
}
