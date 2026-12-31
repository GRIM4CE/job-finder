import { isDeviceInviteUsable } from "@job-finder/sign-in/device-invite";
import { isEnrollmentAllowed } from "@job-finder/sign-in/enrollment";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import lensLogo from "@job-finder/design-system/lens-logo.svg";
import { Text } from "@job-finder/design-system/text";
import Image from "next/image";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { readSession } from "../../../request/signed-in-session";
import styles from "./entry-column.module.scss";
import {
  AddDeviceButton,
  CreatePasskeyButton,
  SignInButton,
} from "../passkey-prompt/passkey-buttons";
import { SignedOutNotice } from "./signed-out-notice";

const LOGO_SIZE = 72;

function AccountColumn({
  heading,
  notice,
  children,
}: {
  heading: string;
  notice?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className={styles.column}>
      <Image
        className={styles.logo}
        src={lensLogo}
        alt=""
        width={LOGO_SIZE}
        height={LOGO_SIZE}
        priority
      />
      <Text as="p" variant="title" className={styles.name}>
        Job Finder
      </Text>
      {notice}
      <Text as="h1" variant="heading" className={styles.heading}>
        {heading}
      </Text>
      {children}
    </main>
  );
}

export async function SetupScreen() {
  // The session is read first: reading the cookie is what tells Next.js to
  // render this page on each request, not once when the app is built.
  const session = await readSession();
  if (!isEnrollmentAllowed(getSharedDatabase(process.env))) {
    redirect(session === undefined ? "/signin" : "/");
  }
  return (
    <AccountColumn heading="Set up this app">
      <Text as="p" variant="body" className={styles.text}>
        No passkey exists yet. Create the first one on this device. After that,
        every visit needs both your tailnet and a passkey.
      </Text>
      <CreatePasskeyButton />
    </AccountColumn>
  );
}

export async function SignInScreen({ isSignedOut }: { isSignedOut: boolean }) {
  if ((await readSession()) !== undefined) {
    redirect("/");
  }
  if (isEnrollmentAllowed(getSharedDatabase(process.env))) {
    redirect("/setup");
  }
  return (
    <AccountColumn
      heading="Sign in"
      notice={isSignedOut ? <SignedOutNotice /> : undefined}
    >
      <Text as="p" variant="body" className={styles.text}>
        Use your passkey. You stay signed in for 30 days from your last visit.
      </Text>
      <SignInButton />
    </AccountColumn>
  );
}

// No session is needed: the code in the link is what allows this device to
// create a passkey.
export function AddDeviceScreen({ code }: { code: string | undefined }) {
  const database = getSharedDatabase(process.env);
  if (code === undefined || !isDeviceInviteUsable(database, code)) {
    return (
      <AccountColumn heading="This link does not work">
        <Text as="p" variant="body" className={styles.text}>
          The link has expired or was already used. Open Settings on a device
          that is signed in and make a new one.
        </Text>
      </AccountColumn>
    );
  }
  return (
    <AccountColumn heading="Add this device">
      <Text as="p" variant="body" className={styles.text}>
        Create a passkey on this device. It will be signed in right away.
      </Text>
      <AddDeviceButton code={code} />
    </AccountColumn>
  );
}
