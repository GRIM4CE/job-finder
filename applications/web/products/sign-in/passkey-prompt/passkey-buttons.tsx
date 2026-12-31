"use client";

import { post } from "@job-finder/http-client/send-request";
import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import {
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { useState } from "react";
import { DEVICE_CODE_HEADER } from "./device-code-header";
import styles from "./passkey-button.module.scss";

type Endpoints = { readonly options: string; readonly verification: string };

const FIRST_PASSKEY: Endpoints = {
  options: "/enrollment/options",
  verification: "/enrollment/verification",
};
const ADDED_DEVICE: Endpoints = {
  options: "/add-device/options",
  verification: "/add-device/verification",
};
const SIGN_IN: Endpoints = {
  options: "/signin/options",
  verification: "/signin/verification",
};
const PASSKEY_TIMEOUT_MILLISECONDS = 30_000;

// False also when the owner cancels the prompt.
async function runPasskeyPrompt<Options, Result>(
  endpoints: Endpoints,
  startPrompt: (options: Options) => Promise<Result>,
  extraHeaders: Record<string, string>,
): Promise<boolean> {
  try {
    const options = {
      headers: extraHeaders,
      timeoutMilliseconds: PASSKEY_TIMEOUT_MILLISECONDS,
    };
    const optionsResponse = await post(endpoints.options, undefined, options);
    if (!optionsResponse.isSuccess) {
      return false;
    }
    const result = await startPrompt(optionsResponse.json as Options);
    const response = await post(endpoints.verification, result, options);
    return response.isSuccess;
  } catch {
    return false;
  }
}

function createPasskey(deviceCode?: string): Promise<boolean> {
  return runPasskeyPrompt(
    deviceCode === undefined ? FIRST_PASSKEY : ADDED_DEVICE,
    (optionsJSON: PublicKeyCredentialCreationOptionsJSON) =>
      startRegistration({ optionsJSON }),
    deviceCode === undefined ? {} : { [DEVICE_CODE_HEADER]: deviceCode },
  );
}

function signInWithPasskey(): Promise<boolean> {
  return runPasskeyPrompt(
    SIGN_IN,
    (optionsJSON: PublicKeyCredentialRequestOptionsJSON) =>
      startAuthentication({ optionsJSON }),
    {},
  );
}

type PasskeyButtonProps = {
  readonly label: string;
  readonly failureMessage: string;
  readonly hint: string;
  readonly run: () => Promise<boolean>;
};

// The server screens cannot pass a function to a client component, so each
// prompt has a small exported wrapper below that names its own.
function PasskeyButton({
  label,
  failureMessage,
  hint,
  run,
}: PasskeyButtonProps) {
  const [isWorking, setIsWorking] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function press(): Promise<void> {
    setIsWorking(true);
    setHasFailed(false);
    if (await run()) {
      window.location.assign("/");
      return;
    }
    setHasFailed(true);
    setIsWorking(false);
  }

  return (
    <>
      <Button
        variant="primary"
        className={styles.button}
        disabled={isWorking}
        onClick={() => {
          void press();
        }}
      >
        {label}
      </Button>
      <Text as="p" variant="error" className={styles.error} role="alert">
        {hasFailed ? failureMessage : ""}
      </Text>
      <Text as="p" variant="hint" className={styles.hint}>
        {hint}
      </Text>
    </>
  );
}

export function CreatePasskeyButton() {
  return (
    <PasskeyButton
      label="Create a passkey"
      failureMessage="The passkey was not created. Try again."
      hint="Your device will ask for Face ID, Touch ID or its screen lock. There is no password."
      run={() => createPasskey()}
    />
  );
}

export function AddDeviceButton({ code }: { code: string }) {
  return (
    <PasskeyButton
      label="Create a passkey"
      failureMessage="The passkey was not created. Try again, or make a new link."
      hint="Your device will ask for Face ID, Touch ID or its screen lock."
      run={() => createPasskey(code)}
    />
  );
}

export function SignInButton() {
  return (
    <PasskeyButton
      label="Sign in with a passkey"
      failureMessage="Sign-in did not work. Try again."
      hint="New laptop or phone? Sign in here with the passkey on your other device; your browser offers a QR code for it. Then add a passkey for this device in Settings."
      run={signInWithPasskey}
    />
  );
}
