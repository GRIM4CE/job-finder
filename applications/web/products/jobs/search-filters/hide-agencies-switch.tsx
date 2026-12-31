"use client";

import { changeHidingAgencies } from "./change-hiding-agencies-action";
import { SearchSwitch } from "./search-switch";

type HideAgenciesSwitchProps = {
  readonly isHiding: boolean;
  readonly className?: string;
};

export function HideAgenciesSwitch(props: HideAgenciesSwitchProps) {
  return (
    <SearchSwitch
      label="Hide agencies"
      field="isHidingAgencies"
      save={changeHidingAgencies}
      {...props}
    />
  );
}
