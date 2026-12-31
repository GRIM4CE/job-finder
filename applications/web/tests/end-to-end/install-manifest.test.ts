import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import { HTTP_OK } from "./test-server.ts";

type ManifestIcon = { src: string; sizes: string; purpose?: string };

test.describe("the web app manifest", () => {
  test("names the app, lists icons that can be fetched and is linked from the sign-in page, without a session @smoke", async ({
    page,
    request,
  }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.status()).toBe(HTTP_OK);
    const manifest = (await response.json()) as { icons: ManifestIcon[] };
    expect(manifest).toMatchObject({
      name: "Job Finder",
      display: "standalone",
      start_url: "/",
    });
    const sizes = manifest.icons.map(
      (icon) => `${icon.sizes} ${icon.purpose ?? "any"}`,
    );
    expect(sizes).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
    for (const icon of manifest.icons) {
      const image = await request.get(icon.src);
      expect(image.status()).toBe(HTTP_OK);
      expect(image.headers()["content-type"]).toBe("image/png");
    }

    await page.goto("/signin");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
    const touchIcon = page.locator('link[rel="apple-touch-icon"]');
    await expect(touchIcon).toHaveAttribute("sizes", "180x180");
    const href = await touchIcon.getAttribute("href");
    const image = await request.get(href ?? "");
    expect(image.status()).toBe(HTTP_OK);
    expect(image.headers()["content-type"]).toBe("image/png");
  });
});
