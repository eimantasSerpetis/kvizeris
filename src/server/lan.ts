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
