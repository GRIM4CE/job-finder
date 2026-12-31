"use client";

import { changeHidingContracts } from "./change-hiding-contracts-action";
import { SearchSwitch } from "./search-switch";

type HideContractsSwitchProps = {
  readonly isHiding: boolean;
  readonly className?: string;
};

export function HideContractsSwitch(props: HideContractsSwitchProps) {
  return (
    <SearchSwitch
      label="Hide contracts"
      field="isHidingContracts"
      save={changeHidingContracts}
      {...props}
    />
  );
}
