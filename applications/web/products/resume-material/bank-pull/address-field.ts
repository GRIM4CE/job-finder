import { isWebAddress } from "@job-finder/utilities/web-address";

export type AddressReading =
  | { readonly isRefused: false; readonly address: string }
  | { readonly isRefused: true };

export function readAddressField(value: string): AddressReading {
  const address = value.trim();
  return isWebAddress(address) && new URL(address).protocol === "https:"
    ? { isRefused: false, address }
    : { isRefused: true };
}
