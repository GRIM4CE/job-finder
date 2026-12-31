import { describe, expect, test } from "vitest";
import { isPublicAddress } from "../public-address.ts";

// Each block of the list the issue gives, with its first and last address.
const REFUSED_BLOCKS = [
  ["0.0.0.0/8", "0.0.0.0", "0.255.255.255"],
  ["0.0.0.0/32", "0.0.0.0", "0.0.0.0"],
  ["10.0.0.0/8", "10.0.0.0", "10.255.255.255"],
  ["100.64.0.0/10", "100.64.0.0", "100.127.255.255"],
  ["127.0.0.0/8", "127.0.0.0", "127.255.255.255"],
  ["169.254.0.0/16", "169.254.0.0", "169.254.255.255"],
  ["172.16.0.0/12", "172.16.0.0", "172.31.255.255"],
  ["192.0.0.0/24", "192.0.0.0", "192.0.0.255"],
  ["192.0.0.0/29", "192.0.0.0", "192.0.0.7"],
  ["192.0.0.8/32", "192.0.0.8", "192.0.0.8"],
  ["192.0.0.170/32", "192.0.0.170", "192.0.0.170"],
  ["192.0.0.171/32", "192.0.0.171", "192.0.0.171"],
  ["192.0.2.0/24", "192.0.2.0", "192.0.2.255"],
  ["192.88.99.0/24", "192.88.99.0", "192.88.99.255"],
  ["192.88.99.2/32", "192.88.99.2", "192.88.99.2"],
  ["192.168.0.0/16", "192.168.0.0", "192.168.255.255"],
  ["198.18.0.0/15", "198.18.0.0", "198.19.255.255"],
  ["198.51.100.0/24", "198.51.100.0", "198.51.100.255"],
  ["203.0.113.0/24", "203.0.113.0", "203.0.113.255"],
  ["240.0.0.0/4", "240.0.0.0", "255.255.255.254"],
  ["255.255.255.255/32", "255.255.255.255", "255.255.255.255"],
  ["224.0.0.0/4", "224.0.0.0", "239.255.255.255"],
  ["::1/128", "::1", "0:0:0:0:0:0:0:1"],
  ["::/128", "::", "0:0:0:0:0:0:0:0"],
  ["::ffff:0:0/96", "::ffff:8.8.8.8", "::ffff:ffff:ffff"],
  ["64:ff9b:1::/48", "64:ff9b:1::", "64:ff9b:1:ffff:ffff:ffff:ffff:ffff"],
  ["100::/64", "100::", "100::ffff:ffff:ffff:ffff"],
  ["100:0:0:1::/64", "100:0:0:1::", "100:0:0:1:ffff:ffff:ffff:ffff"],
  ["2001::/23", "2001::", "2001:1ff:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["2001::/32", "2001::", "2001:0:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["2001:2::/48", "2001:2::", "2001:2:0:ffff:ffff:ffff:ffff:ffff"],
  ["2001:10::/28", "2001:10::", "2001:1f:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["2001:db8::/32", "2001:db8::", "2001:db8:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["2002::/16", "2002::", "2002:ffff:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["3fff::/20", "3fff::", "3fff:fff:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["5f00::/16", "5f00::", "5f00:ffff:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["fc00::/7", "fc00::", "fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["fe80::/10", "fe80::", "febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff"],
  ["ff00::/8", "ff00::", "ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff"],
] as const;

// The addresses just outside those blocks, and a few in everyday use.
const PUBLIC_ADDRESSES = [
  "1.0.0.0",
  "8.8.8.8",
  "9.255.255.255",
  "11.0.0.0",
  "100.63.255.255",
  "100.128.0.0",
  "126.255.255.255",
  "128.0.0.0",
  "169.253.255.255",
  "169.255.0.0",
  "172.15.255.255",
  "172.32.0.0",
  "191.255.255.255",
  "192.0.1.0",
  "192.0.3.0",
  "192.88.98.255",
  "192.88.100.0",
  "192.167.255.255",
  "192.169.0.0",
  "198.17.255.255",
  "198.20.0.0",
  "198.51.99.255",
  "198.51.101.0",
  "203.0.112.255",
  "203.0.114.0",
  "223.255.255.255",
  "::2",
  "64:ff9b:2::",
  "100:0:0:2::",
  "101::",
  "2001:200::",
  "2001:4860:4860::8888",
  "2001:db7:ffff:ffff:ffff:ffff:ffff:ffff",
  "2001:db9::",
  "2003::",
  "2606:4700:4700::1111",
  "3fff:1000::",
  "5eff:ffff::",
  "5f01::",
  "fbff:ffff::",
  "fe7f:ffff::",
  "fec0::",
  "feff:ffff::",
];

describe("isPublicAddress", () => {
  test.each(REFUSED_BLOCKS)(
    "refuses an address in %s",
    (_block, first, last) => {
      expect(isPublicAddress(first)).toBe(false);
      expect(isPublicAddress(last)).toBe(false);
    },
  );

  test.each(PUBLIC_ADDRESSES)("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  test.each([
    "64:ff9b::192.168.1.1",
    "64:ff9b::c0a8:101",
    "64:FF9B:0:0:0:0:0A00:0001",
    "64:ff9b:0:0:0:0:127.0.0.1",
    "64:ff9b::a9fe:a9fe",
    "64:ff9b::",
  ])("refuses %s, a private IPv4 address behind NAT64", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  test.each([
    "64:ff9b::8.8.8.8",
    "64:ff9b::808:808",
    "64:FF9B:0000:0000:0000:0000:0808:0808",
    "64:ff9b::11.0.0.0",
  ])("allows %s, a public IPv4 address behind NAT64", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  test.each([
    "",
    "localhost",
    "jobs.example.com",
    "8.8.8",
    "8.8.8.8/32",
    "[2606:4700:4700::1111]",
    "2606:4700:4700::1111%en0",
  ])("refuses %j, which is no plain address", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});
