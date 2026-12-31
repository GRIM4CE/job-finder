"use client";

import { Select } from "@job-finder/design-system/select";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, type ChangeEvent } from "react";

type AddressSelectProps = {
  readonly label: string;
  // The address of the option that is shown.
  readonly address: string;
  readonly options: readonly {
    readonly address: string;
    readonly name: string;
  }[];
};

// The shown option follows the address, so Back and a reload agree with it. The
// pick shows at once, before the next list has arrived. autoComplete="off"
// stops the browser from restoring an old pick over the address's option.
export function AddressSelect({ label, address, options }: AddressSelectProps) {
  const router = useRouter();
  const [shownAddress, showAddress] = useOptimistic(address);

  function pickAddress(event: ChangeEvent<HTMLSelectElement>): void {
    const { value } = event.currentTarget;
    startTransition(() => {
      showAddress(value);
      router.push(value);
    });
  }

  return (
    <Select
      variant="plain"
      label={label}
      autoComplete="off"
      value={shownAddress}
      onChange={pickAddress}
    >
      {options.map((option) => (
        <option key={option.address} value={option.address}>
          {option.name}
        </option>
      ))}
    </Select>
  );
}
