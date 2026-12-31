"use client";

import { Switch } from "@job-finder/design-system/switch";
import { startTransition, useOptimistic, type ChangeEvent } from "react";
import { HIDING_OFF, HIDING_ON } from "./hiding-agencies";

type SearchSwitchProps = {
  readonly label: string;
  // The name the choice is sent under.
  readonly field: string;
  readonly isHiding: boolean;
  readonly save: (formData: FormData) => Promise<void>;
  readonly className?: string;
};

// The switch moves at once. It shows the stored state again when the save is
// over, so a save that failed leaves it where it was.
export function SearchSwitch({
  label,
  field,
  isHiding,
  save,
  className,
}: SearchSwitchProps) {
  const [isShownOn, showOn] = useOptimistic(isHiding);

  function change(event: ChangeEvent<HTMLInputElement>): void {
    const isOn = event.currentTarget.checked;
    const formData = new FormData();
    formData.set(field, isOn ? HIDING_ON : HIDING_OFF);
    startTransition(async () => {
      showOn(isOn);
      await save(formData).catch(() => undefined);
    });
  }

  return (
    <Switch
      label={label}
      className={className}
      checked={isShownOn}
      onChange={change}
    />
  );
}
