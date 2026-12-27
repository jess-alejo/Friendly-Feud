import path from "node:path";
import { expect, Locator, Page, test } from "@playwright/test";
import { Setup } from "./lib/Setup.js";
import { AdminPage } from "./models/AdminPage.js";
import { GamePage } from "./models/GamePage.js";
import { LoginPage } from "./models/LoginPage.js";

const LOGO_PATH = path.resolve(process.cwd(), "../public/title.png");

const HOME_SIZES = [
  { width: 1280, height: 650 },
  { width: 1280, height: 720 },
  { width: 1366, height: 650 },
  { width: 1440, height: 780 },
  { width: 1920, height: 950 },
];
const GAME_SIZES = [{ width: 1024, height: 576 }, ...HOME_SIZES, { width: 1920, height: 1080 }];

// Headless Chromium hides scrollbars by default, which also hides the overflow that they cause.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

/** macOS can draw scrollbars over the page. A styled scrollbar always takes space. */
async function useClassicScrollbars(page: Page) {
  await page.addStyleTag({ content: "html::-webkit-scrollbar { width: 15px; height: 15px }" });
}

/** Waits for size transitions to end, because a logo that still grows can fit by accident. */
async function overflow(page: Page) {
  return page.evaluate(async () => {
    const transitions = document.getAnimations().filter((animation) => animation instanceof CSSTransition);
    await Promise.allSettled(transitions.map((transition) => transition.finished));
    const root = document.documentElement;
    return { x: root.scrollWidth - root.clientWidth, y: root.scrollHeight - root.clientHeight };
  });
}

/** The page has no scrollbars, and nothing is cut off at an edge of the window. */
async function expectToFit(page: Page, content: Locator[], sizes = GAME_SIZES) {
  for (const size of sizes) {
    const label = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await expect.poll(() => overflow(page), { message: `overflow at ${label}` }).toEqual({ x: 0, y: 0 });
    for (const locator of content) {
      await expect(locator, `inside the window at ${label}`).toBeInViewport({ ratio: 0.99 });
    }
  }
}

async function expectNoHorizontalOverflow(page: Page) {
  for (const size of GAME_SIZES) {
    await page.setViewportSize(size);
    await expect
      .poll(async () => (await overflow(page)).x, { message: `overflow at ${size.width}x${size.height}` })
      .toBe(0);
  }
}

async function openGameWindow(s: Setup) {
  const host = await s.host();
  const adminPage = new AdminPage(host.page);
  await adminPage.gameSelector.selectOption({ index: 1 });
  const page = await host.context.newPage();
  await page.goto("/game");
  await expect(page.locator("#titleLogoImg svg")).toBeVisible();
  await useClassicScrollbars(page);
  await useClassicScrollbars(host.page);
  return { adminPage, page, gamePage: new GamePage(page) };
}

/** Gives every answer of the current final round player the most points. */
async function answerFinalRound(adminPage: AdminPage) {
  for (const answer of adminPage.finalRound.answers.slice(0, 4)) {
    await answer.input.fill("A long answer for the board");
    await answer.selector.selectOption({ index: 1 });
    await answer.reveal.click();
    await answer.submit.click();
  }
}

test("home page fits the window", async ({ page }) => {
  const loginPage = new LoginPage(page);
  await page.goto("/");
  await useClassicScrollbars(page);

  await expectToFit(
    page,
    [
      page.locator("#titleLogoImg ellipse").first(),
      loginPage.joinRoomButton,
      loginPage.hostRoomButton,
      page.getByRole("link", { name: "source code" }),
    ],
    HOME_SIZES
  );
});

test("home page scrolls in a small window without covered content", async ({ page }) => {
  const loginPage = new LoginPage(page);
  await page.goto("/");
  await useClassicScrollbars(page);

  for (const size of [
    { width: 1024, height: 400 },
    { width: 390, height: 600 },
  ]) {
    await page.setViewportSize(size);
    await expect.poll(async () => (await overflow(page)).x).toBe(0);
    // A trial click fails if another element, such as the footer, covers the button.
    await loginPage.hostRoomButton.click({ trial: true });
    await page.getByRole("link", { name: "source code" }).click({ trial: true });
    const button = (await loginPage.hostRoomButton.boundingBox())!;
    const footer = (await page.getByRole("link", { name: "source code" }).boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(footer.y);
  }
});

test("title screen fits the game window", async ({ browser }) => {
  const { adminPage, page, gamePage } = await openGameWindow(new Setup(browser));
  const teams = [gamePage.getTeamNameByIndex(0), gamePage.roomCodeText, gamePage.getTeamNameByIndex(1)];
  const logo = page.locator("#titleLogoImg ellipse").first();
  const customLogo = page.getByAltText("Game logo");
  await expectToFit(page, [logo, ...teams]);

  await adminPage.openSettings();
  await expectNoHorizontalOverflow(adminPage.page);
  await adminPage.logoUpload.setInputFiles(LOGO_PATH);
  await expect(customLogo).toBeVisible();
  await expectToFit(page, [customLogo, ...teams]);

  await adminPage.page.getByText("Hide Join Info").click();
  await expect(gamePage.roomCodeText).toBeHidden();
  await expectToFit(page, [customLogo]);
  await gamePage.quitButton.click({ trial: true });

  await adminPage.deleteLogoButton.click();
  await expectToFit(page, [logo]);
});

test("rounds fit the game window", async ({ browser }) => {
  const { adminPage, page, gamePage } = await openGameWindow(new Setup(browser));
  await adminPage.startRoundOneButton.click();
  await expect(gamePage.roundPointsTeam1).toBeVisible();

  await expectToFit(page, [gamePage.roundPointsTeamtotal, gamePage.roundPointsTeam1, gamePage.roundPointsTeam2]);
  await expectNoHorizontalOverflow(adminPage.page);
});

test("final round fits the game window", async ({ browser }) => {
  const { adminPage, page, gamePage } = await openGameWindow(new Setup(browser));
  const board = [page.locator("#finalRoundTitle"), gamePage.finalRoundTimerLabel];
  await adminPage.finalRound.button.click();
  await answerFinalRound(adminPage);
  await expect(gamePage.finalRound.points[0][3]).toBeVisible();
  await expectToFit(page, [...board, gamePage.finalRound.points[0][3]]);

  await adminPage.startFinalRound2Button.click();
  await answerFinalRound(adminPage);
  await adminPage.revealFirstRoundFinalButton.click();
  const winText = page.locator("#finalRoundWinText");
  await expect(winText).toBeVisible();
  await expectToFit(page, [...board, gamePage.finalRound.points[1][3], winText]);
  await expectNoHorizontalOverflow(adminPage.page);
});

test("team vs team final round fits the game window", async ({ browser }) => {
  const { adminPage, page, gamePage } = await openGameWindow(new Setup(browser));
  await adminPage.openSettings();
  await adminPage.page.locator("#finalRoundTeamsInput").check();
  await adminPage.finalRound.button.click();

  await expectToFit(page, [
    page.locator("#finalRoundTeamScore0"),
    page.locator("#finalRoundTeamScore1"),
    page.locator("#finalRoundTeam1TotalPointsText"),
    gamePage.finalRoundTimerLabel,
  ]);
});
