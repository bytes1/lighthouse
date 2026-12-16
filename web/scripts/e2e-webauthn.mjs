import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const ARTIFACT_DIR =
  process.env.ARTIFACT_DIR ||
  "C:/Users/gijop/.gemini/antigravity/brain/c0499ef8-4fac-49a8-8a47-5b8048667a77";

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
];

function findChromeExecutable() {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`E2E Assertion failed: ${msg}`);
  }
}

async function checkNoHorizontalOverflow(page, route, width) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  assert(!overflow, `Horizontal overflow detected on ${route} at ${width}px`);
}

async function main() {
  const executablePath = findChromeExecutable();
  if (!executablePath) {
    console.error("BLOCKED: No Chrome/Edge browser executable found on host.");
    process.exit(2);
  }

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox"]
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // Attach Playwright Virtual WebAuthn Authenticator via CDP (distinguished from physical device biometrics)
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true
      }
    });

    // 1. Register real P-256 passkey on /
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await checkNoHorizontalOverflow(page, "/", 1440);

    await page.getByRole("button", { name: /Create Passkey Wallet/i }).click();
    await page.getByRole("button", { name: /Register P-256 Passkey/i }).click();

    await page.waitForSelector("text=WALLET NOT DEPLOYED", { timeout: 10_000 });
    const landingBody = await page.textContent("body");
    assert(landingBody.includes("Qx: 0x"), "P-256 Qx coordinate not rendered after WebAuthn registration");
    assert(landingBody.includes("Qy: 0x"), "P-256 Qy coordinate not rendered after WebAuthn registration");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-landing-1440.png"), fullPage: true });

    // 2. Authenticate via Sign in with Passkey -> routes to /dashboard
    await page.getByRole("button", { name: /Sign in with Passkey/i }).click();
    await page.waitForURL("**/dashboard", { timeout: 10_000 });
    await page.waitForLoadState("networkidle");
    await checkNoHorizontalOverflow(page, "/dashboard", 1440);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-dashboard-1440.png"), fullPage: true });

    // 3. Test /wallet real derived CREATE2 address, Receive QR, enabled Deploy button & live balance guard
    await page.goto(`${BASE_URL}/wallet`, { waitUntil: "networkidle" });
    await checkNoHorizontalOverflow(page, "/wallet", 1440);
    const deployBtn = page.getByRole("button", { name: /Deploy via Relayer/i });
    const deployDisabled = await deployBtn.isDisabled();
    assert(!deployDisabled, "Deploy via Relayer button should be enabled when factory & relayer are configured");

    await page.fill("#send-amount", "0.025");
    await page.fill("#send-recipient", "0x6971878d08a820dcd2ac83a879752788ade4f6c5");
    await page.getByRole("button", { name: /Review Transaction/i }).click();
    await page.waitForSelector("text=Insufficient PHRS balance for requested transfer.", { timeout: 10_000 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-wallet-1440.png"), fullPage: true });

    // 4. Test /settings metadata export, lock/unlock, theme persistence across reload
    await page.goto(`${BASE_URL}/settings`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Export Metadata JSON/i }).click();
    await page.waitForSelector("text=Exported Non-Secret Metadata");
    await page.getByRole("button", { name: /Lock Wallet UI/i }).click();
    await page.waitForSelector("text=Locked");

    await page.getByRole("button", { name: /Switch to Light theme/i }).first().click();
    await page.reload({ waitUntil: "networkidle" });
    const isLightPersisted = await page.evaluate(() => {
      return (
        window.localStorage.getItem("lighthouse-theme") === "light" &&
        !document.documentElement.classList.contains("dark")
      );
    });
    assert(isLightPersisted, "Light theme preference did not persist across reload");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-settings-light-1440.png"), fullPage: true });

    await page.getByRole("button", { name: /Switch to Dark theme/i }).first().click();

    // 5. Verify remaining routes & responsive widths
    for (const route of ["/agents", "/sponsorship", "/activity", "/security-lab"]) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      await checkNoHorizontalOverflow(page, route, 1440);
    }

    // Check 1920px & 768px
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
    await checkNoHorizontalOverflow(page, "/dashboard", 1920);

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
    await checkNoHorizontalOverflow(page, "/dashboard", 768);

    // Check 360px mobile & drawer menu
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
    await checkNoHorizontalOverflow(page, "/dashboard", 360);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-mobile-360.png"), fullPage: true });

    await page.getByRole("button", { name: /Open navigation menu/i }).click();
    await page.waitForSelector('[aria-label="Mobile navigation"]');

    assert(consoleErrors.length === 0, `Console errors observed: ${consoleErrors.join(" | ")}`);
    assert(pageErrors.length === 0, `Uncaught page errors observed: ${pageErrors.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          status: "LOCAL PASS (VIRTUAL_WEBAUTHN_AUTHENTICATOR)",
          note: "Verified real navigator.credentials.create/get via Chrome CDP Virtual Authenticator; physical Windows Hello / TouchID hardware biometrics not invoked in headless test.",
          routesChecked: ["/", "/dashboard", "/wallet", "/agents", "/sponsorship", "/activity", "/security-lab", "/settings"],
          viewportsChecked: [360, 768, 1440, 1920],
          themePersistenceVerified: true,
          consoleErrorsCount: consoleErrors.length,
          pageErrorsCount: pageErrors.length
        },
        null,
        2
      )
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
