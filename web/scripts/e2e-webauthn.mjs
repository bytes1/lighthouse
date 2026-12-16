import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const ARTIFACT_DIR =
  process.env.ARTIFACT_DIR ||
  path.resolve("../evidence/private/onboarding");
mkdirSync(ARTIFACT_DIR, { recursive: true });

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
    page.setDefaultTimeout(12000);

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

    // Only browser-local credentials in this isolated context. No relay writes.
    await page.route("**/api/relay/**", route => route.abort());
    const button = name => page.getByRole("button", { name });
    const landingClean = async () => {
      const visible = await page.locator("body").innerText();
      assert(!/Qx:|Qy:|P-256|RP ID|Open App|BLOCKED/i.test(visible), "Unexpected onboarding details");
    };
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await button(/Create passkey wallet/i).waitFor();
    await landingClean();
    for (const [width, height] of [[1920,1080],[1440,900],[900,640],[768,1024],[390,844],[360,800],[320,568]]) {
      await page.setViewportSize({ width, height });
      await checkNoHorizontalOverflow(page, "/", width);
      const box = await button(/Create passkey wallet/i).boundingBox();
      assert(box && box.y + box.height <= height, "Create action below fold at " + width);
      if ([1440, 768, 390, 320].includes(width))
        await page.screenshot({ path: path.join(ARTIFACT_DIR, "landing-" + width + ".png"), fullPage: true });
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button(/Switch to Light theme/i).click();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "landing-light-320.png"), fullPage: true });
    await button(/Switch to Dark theme/i).click();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await button(/Import wallet/i).click();
    await page.getByLabel("Wallet file").setInputFiles({ name:"invalid.json", mimeType:"application/json", buffer: Buffer.from("{}") });
    await button(/Continue with passkey/i).click();
    await page.getByRole("alert").waitFor();
    await checkNoHorizontalOverflow(page, "import", 320);
    await page.keyboard.press("Escape");
    await button(/Watch an address/i).click();
    await page.getByLabel("Public address").fill("invalid");
    await button(/View balance/i).click();
    await page.getByRole("alert").waitFor();
    await page.keyboard.press("Escape");

    // Registration unlocks once and continues directly to the dashboard.
    await page.setViewportSize({ width: 390, height: 844 });
    await button(/Create passkey wallet/i).click();
    await page.waitForURL("**/dashboard", { timeout: 10000 });
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await button(/Open wallet/i).waitFor();
    await landingClean();
    assert(await button(/Create passkey wallet/i).count() === 0, "Duplicate create action");
    await button(/Open wallet/i).click();
    await page.waitForURL("**/dashboard");
    await page.goto(BASE_URL + "/settings", { waitUntil: "networkidle" });
    const download = page.waitForEvent("download");
    await button(/Export Metadata JSON/i).click();
    const backupPath = await (await download).path();
    await button(/Lock Wallet UI/i).click();
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await button(/Unlock with passkey/i).waitFor();
    await landingClean();
    await page.setViewportSize({ width: 320, height: 568 });
    await checkNoHorizontalOverflow(page, "unlock", 320);
    const unlock = await button(/Unlock with passkey/i).boundingBox();
    assert(unlock && unlock.y + unlock.height <= 568, "Unlock action below fold");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "returning-390.png"), fullPage: true });
    await button(/Unlock with passkey/i).click();
    await page.waitForURL("**/dashboard");
    // Restore the same wallet from a clean browser storage state.
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await button(/Import wallet/i).click();
    await page.getByLabel("Wallet file").setInputFiles(backupPath);
    await button(/Continue with passkey/i).click();
    await page.waitForURL("**/dashboard", { timeout: 10000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForLoadState("networkidle");
    await checkNoHorizontalOverflow(page, "/dashboard", 1440);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-dashboard-1440.png"), fullPage: true });

    // Check balance guard without deploying the virtual test wallet.
    await page.goto(`${BASE_URL}/wallet`, { waitUntil: "networkidle" });
    await checkNoHorizontalOverflow(page, "/wallet", 1440);
    const deployBtn = page.getByRole("button", { name: /Deploy via Relayer/i });
    const deployDisabled = await deployBtn.isDisabled();
    const state = await (await page.request.get(BASE_URL + "/api/wallet/state")).json();
    const canDeploy = state.factory.configured && state.relayer.enabled && state.relayer.configured && !state.relayer.localWallet;
    assert(deployDisabled === !canDeploy, "Deploy button should respect the relay configuration");

    await page.fill("#send-amount", "0.025");
    await page.fill("#send-recipient", "0x6971878d08a820dcd2ac83a879752788ade4f6c5");
    await page.getByRole("button", { name: /Review Transaction/i }).click();
    await page.waitForSelector("text=Insufficient PHRS balance for requested transfer.", { timeout: 10_000 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "part08-wallet-1440.png"), fullPage: true });

    // 4. Test /settings dropdown, metadata export, lock/unlock, theme persistence across reload
    await page.goto(`${BASE_URL}/settings`, { waitUntil: "networkidle" });
    const netConfigToggle = page.getByRole("button", { name: /Network, Contracts & Relayer Configuration/i });
    assert((await netConfigToggle.getAttribute("aria-expanded")) === "false", "Network config dropdown should start collapsed");
    await netConfigToggle.click();
    assert((await netConfigToggle.getAttribute("aria-expanded")) === "true", "Network config dropdown should expand on click");
    await page.waitForSelector("text=WalletFactory");
    await checkNoHorizontalOverflow(page, "/settings", 1440);
    await netConfigToggle.click();
    assert((await netConfigToggle.getAttribute("aria-expanded")) === "false", "Network config dropdown should collapse on second click");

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
          viewportsChecked: [320, 360, 390, 768, 1440, 1920],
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
