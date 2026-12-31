"use server";

import { saveBankSource } from "@job-finder/database/bank-source-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { readAddressField } from "./address-field";

// A refused save hands back what was typed, for the field to keep.
export type AddressState =
  | { readonly isRefused: false }
  | { readonly isRefused: true; readonly typed: string };

export async function saveAddress(
  _previous: AddressState,
  formData: FormData,
): Promise<AddressState> {
  if ((await requireSignedInAction()) === undefined) {
    return { isRefused: false };
  }
  const typed = readFormText(formData.get("address"));
  const reading = readAddressField(typed);
  if (reading.isRefused) {
    return { isRefused: true, typed };
  }
  saveBankSource(
    getSharedDatabase(process.env),
    reading.address,
    new Date().toISOString(),
  );
  revalidatePath("/settings/bank-pull");
  return { isRefused: false };
}
