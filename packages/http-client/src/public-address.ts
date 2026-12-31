import { BlockList, isIPv4, isIPv6 } from "node:net";

// The blocks of the IANA special-purpose registries that are not marked as
// reachable from everywhere, and multicast.
const REFUSED_IPV4_BLOCKS = [
  "0.0.0.0/8",
  "0.0.0.0/32",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.0.0/29",
  "192.0.0.8/32",
  "192.0.0.170/32",
  "192.0.0.171/32",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.88.99.2/32",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "240.0.0.0/4",
  "255.255.255.255/32",
  "224.0.0.0/4",
];

const REFUSED_IPV6_BLOCKS = [
  "::1/128",
  "::/128",
  "::ffff:0:0/96",
  "64:ff9b:1::/48",
  "100::/64",
  "100:0:0:1::/64",
  "2001::/23",
  "2001::/32",
  "2001:2::/48",
  "2001:10::/28",
  "2001:db8::/32",
  "2002::/16",
  "3fff::/20",
  "5f00::/16",
  "fc00::/7",
  "fe80::/10",
  "ff00::/8",
];

// RFC 6052: an address here is judged by the IPv4 address in its last 32 bits.
const NAT64_PREFIX = "64:ff9b::";
const NAT64_PREFIX_BITS = 96;

// Two lists: in one, ::ffff:0:0/96 would match every IPv4 address.
const refusedIpv4 = new BlockList();
const refusedIpv6 = new BlockList();

function subnetOf(block: string): { address: string; bits: number } {
  const [address, bits] = block.split("/");
  return { address, bits: Number(bits) };
}

for (const { address, bits } of REFUSED_IPV4_BLOCKS.map(subnetOf)) {
  refusedIpv4.addSubnet(address, bits, "ipv4");
  refusedIpv6.addSubnet(
    `${NAT64_PREFIX}${address}`,
    NAT64_PREFIX_BITS + bits,
    "ipv6",
  );
}
for (const { address, bits } of REFUSED_IPV6_BLOCKS.map(subnetOf)) {
  refusedIpv6.addSubnet(address, bits, "ipv6");
}

// False for text that is no address. A zone id names a link of this machine,
// so an address with one is not public either.
export function isPublicAddress(address: string): boolean {
  if (isIPv4(address)) {
    return !refusedIpv4.check(address, "ipv4");
  }
  return (
    isIPv6(address) &&
    !address.includes("%") &&
    !refusedIpv6.check(address, "ipv6")
  );
}
