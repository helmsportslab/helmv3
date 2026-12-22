import { beforeEach, describe, expect, it, vi } from 'vitest';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('node:dns', () => ({ promises: { lookup } }));

import { isBlockedAddress, isSafePushEndpoint, isSafePushEndpointShape } from '@/lib/security/ssrf';

/** Each range at its edges: the addresses just outside, and the first and last inside. */
const RANGES: Array<{ range: string; inside: string[]; outside: string[] }> = [
  { range: '100.64.0.0/10', inside: ['100.64.0.0', '100.127.255.255'], outside: ['100.63.255.255', '100.128.0.0'] },
  { range: '192.0.0.0/24', inside: ['192.0.0.0', '192.0.0.255'], outside: ['191.255.255.255', '192.0.1.0'] },
  { range: '198.18.0.0/15', inside: ['198.18.0.0', '198.19.255.255'], outside: ['198.17.255.255', '198.20.0.0'] },
  {
    range: '64:ff9b::/96',
    inside: ['64:ff9b::', '64:ff9b::ffff:ffff'],
    outside: ['64:ff9a:ffff:ffff:ffff:ffff:ffff:ffff', '64:ff9b::1:0:0'],
  },
  {
    range: '2002::/16',
    inside: ['2002::', '2002:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: ['2001:ffff:ffff:ffff:ffff:ffff:ffff:ffff', '2003::'],
  },
  {
    range: '64:ff9b:1::/48',
    inside: ['64:ff9b:1::', '64:ff9b:1:ffff:ffff:ffff:ffff:ffff'],
    outside: ['64:ff9b:0:ffff:ffff:ffff:ffff:ffff', '64:ff9b:2::'],
  },
  {
    range: '2001::/32',
    inside: ['2001::', '2001:0:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: ['2000:ffff:ffff:ffff:ffff:ffff:ffff:ffff', '2001:1::'],
  },
  // The addresses either side of fec0::/10 are link-local and multicast, blocked in their own right.
  { range: 'fec0::/10', inside: ['fec0::', 'feff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'], outside: [] },
  // The ranges refused before, so the rewrite of the IPv6 test cannot drop one.
  {
    range: 'fc00::/7',
    inside: ['fc00::', 'fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: ['fbff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', 'fe00::'],
  },
  {
    range: 'fe80::/10',
    inside: ['fe80::', 'febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: ['fe7f:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
  },
  { range: 'ff00::/8', inside: ['ff00::', 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'], outside: [] },
];

const asUrl = (address: string) => `https://${address.includes(':') ? `[${address}]` : address}/push`;
const cases = (side: 'inside' | 'outside') => RANGES.flatMap((r) => r[side].map((address) => [r.range, address] as const));

beforeEach(() => {
  lookup.mockReset();
});

describe('SSRF guard: range edges', () => {
  it.each(cases('inside'))('%s refuses %s as a literal and as a resolved record', async (_range, address) => {
    expect(isBlockedAddress(address)).toBe(true);
    expect(isSafePushEndpointShape(asUrl(address))).toBe(false);
    lookup.mockResolvedValue([{ address }]);
    await expect(isSafePushEndpoint('https://push.example/x')).resolves.toBe(false);
  });

  it.each(cases('outside'))('%s leaves %s alone', async (_range, address) => {
    expect(isBlockedAddress(address)).toBe(false);
    expect(isSafePushEndpointShape(asUrl(address))).toBe(true);
    lookup.mockResolvedValue([{ address }]);
    await expect(isSafePushEndpoint('https://push.example/x')).resolves.toBe(true);
  });
});

describe('SSRF guard: other spellings of the same address', () => {
  it.each([
    ['IPv4-mapped, dotted', '::ffff:100.64.0.1'],
    ['IPv4-mapped, hex', '::ffff:c612:1'],
    ['IPv4-mapped, uncompressed', '0:0:0:0:0:ffff:c000:1'],
    ['IPv4-mapped, zero-padded', '0000:0000:0000:0000:0000:ffff:100.64.0.1'],
    ['NAT64 of the metadata address, dotted', '64:ff9b::169.254.169.254'],
    ['NAT64 of the metadata address, hex', '64:ff9b::a9fe:a9fe'],
    ['NAT64, uncompressed', '0064:ff9b:0000:0000:0000:0000:a9fe:a9fe'],
    ['NAT64, upper case', '64:FF9B::A9FE:A9FE'],
    ['6to4 of the metadata address', '2002:a9fe:a9fe::1'],
    ['site-local with a zone', 'fec0::1%en0'],
    ['loopback, uncompressed', '0:0:0:0:0:0:0:1'],
  ])('refuses %s', (_label, address) => {
    expect(isBlockedAddress(address)).toBe(true);
    // The URL parser takes no zone id here, so that spelling reaches the guard from DNS only.
    if (!address.includes('%')) expect(isSafePushEndpointShape(asUrl(address))).toBe(false);
  });

  it.each([
    ['decimal', 'https://1681915905/push'], // 100.64.0.1
    ['hex', 'https://0xc6120001/push'], // 198.18.0.1
    ['octal', 'https://0300.0.0.01/push'], // 192.0.0.1
    ['short', 'https://100.64.1/push'], // 100.64.0.1
    ['trailing dot', 'https://198.18.0.1./push'],
  ])('refuses an IPv4 literal in %s form', (_label, url) => {
    expect(isSafePushEndpointShape(url)).toBe(false);
  });

  it('refuses text with a colon that is not an address', () => {
    expect(isBlockedAddress('2606:4700::1::1')).toBe(true);
  });

  it('accepts ordinary public addresses, short hextets included', () => {
    for (const address of ['93.184.216.34', '2606:4700::6810:1', '64::1', 'fc0::1', '202::1']) {
      expect(isBlockedAddress(address), address).toBe(false);
    }
  });
});
