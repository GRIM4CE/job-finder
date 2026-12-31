"use client";

import { Switch } from "@job-finder/design-system/switch";
import { startTransition, useOptimistic, type ChangeEvent } from "react";
import { changeHidingAgencies } from "./change-hiding-agencies-action";
import { HIDING_OFF, HIDING_ON } from "./hiding-agencies";

type HideAgenciesSwitchProps = {
  readonly isHiding: boolean;
  readonly className?: string;
};

// The switch moves at once. It shows the stored state again when the save is
// over, so a save that failed leaves it where it was.
export function HideAgenciesSwitch({
  isHiding,
  className,
}: HideAgenciesSwitchProps) {
  const [isShownOn, showOn] = useOptimistic(isHiding);

  function change(event: ChangeEvent<HTMLInputElement>): void {
    const isOn = event.currentTarget.checked;
    const formData = new FormData();
    formData.set("isHidingAgencies", isOn ? HIDING_ON : HIDING_OFF);
    startTransition(async () => {
      showOn(isOn);
      await changeHidingAgencies(formData).catch(() => undefined);
    });
  }

  return (
    <Switch
      label="Hide agencies"
      className={className}
      checked={isShownOn}
      onChange={change}
    />
  );
}
