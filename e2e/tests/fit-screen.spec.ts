import path from "node:path";
import { expect, Locator, Page, test } from "@playwright/test";
import { Setup } from "./lib/Setup.js";
import { AdminPage } from "./models/AdminPage.js";
import { BuzzerPage } from "./models/BuzzerPage.js";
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
const HOST_SIZES = [...HOME_SIZES, { width: 1440, height: 900 }, { width: 1920, height: 1080 }];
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

/** A game with the most content that the host screen must show at one time. */
const FULL_GAME = {
  rounds: [
    {
      question:
        "Ano ang ginagawa ng buong pamilya habang naghihintay ng pagkain sa handaan, bago pa dumating ang lahat ng bisita?",
      multiply: 2,
      answers: Array.from({ length: 8 }, (_, i) => ({ ans: `Nagkukuwentuhan sila ${i + 1}`, pnt: 20 - i })),
    },
  ],
  final_round: Array.from({ length: 5 }, (_, i) => ({
    question:
      i < 2
        ? `Kung 6 PM ang nakasulat sa invite, anong oras talaga nagsisimula ang party ${i + 1}?`
        : `Magbigay ng pagkain na laging nauubos ${i + 1}.`,
    answers: [
      ["Bibingka at puto bumbong", 45],
      ["Suman", 20],
    ],
  })),
  final_round_timers: [20, 25],
};

async function openHostScreen(s: Setup) {
  const host = await s.host();
  const adminPage = new AdminPage(host.page);
  await useClassicScrollbars(host.page);
  await host.page.locator("#gamePickerFileUpload").setInputFiles({
    name: "full.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(FULL_GAME)),
  });
  await expect(adminPage.startRoundOneButton).toBeVisible();
  return { adminPage, page: host.page };
}

/** Gives every answer of the current final round player the most points. */
async function answerFinalRound(adminPage: AdminPage, gameWindowAnswers: Locator[]) {
  for (const [i, answer] of adminPage.finalRound.answers.slice(0, gameWindowAnswers.length).entries()) {
    await answer.input.fill("A long answer for the board");
    await answer.selector.selectOption({ index: 1 });
    await answer.reveal.click();
    await expect(gameWindowAnswers[i]).toBeVisible();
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
  await answerFinalRound(adminPage, gamePage.finalRound.answers[0].slice(0, 4));
  await expect(gamePage.finalRound.points[0][3]).toBeVisible();
  await expectToFit(page, [...board, gamePage.finalRound.points[0][3]]);

  await adminPage.startFinalRound2Button.click();
  await answerFinalRound(adminPage, gamePage.finalRound.answers[1].slice(0, 4));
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

test("host title screen fits the window", async ({ browser }) => {
  const { adminPage, page } = await openHostScreen(new Setup(browser));

  await expectToFit(
    page,
    [
      adminPage.openGameWindowButton,
      adminPage.settingsButton,
      adminPage.startRoundOneButton,
      adminPage.finalRound.button,
      adminPage.playTitleMusicButton,
      adminPage.pauseTitleMusicButton,
      adminPage.uploadTitleMusicButton,
    ],
    HOST_SIZES
  );
});

test("host round screen fits the window", async ({ browser }) => {
  const { adminPage, page } = await openHostScreen(new Setup(browser));
  await adminPage.startRoundOneButton.click();

  await expectToFit(
    page,
    [
      adminPage.currentRoundQuestionText,
      ...adminPage.questions.slice(0, 8),
      adminPage.team0GivePointsButton,
      adminPage.team1GivePointsButton,
      adminPage.team0MistakeButton,
      adminPage.team1MistakeButton,
      adminPage.showMistakeButton,
      adminPage.resetMistakesButton,
      adminPage.hideQuestionsInput,
      adminPage.multiplierInput,
      adminPage.nextRoundButton,
      adminPage.playTitleMusicButton,
    ],
    HOST_SIZES
  );
});

for (const teamMode of [false, true]) {
  test(`host final round screen fits the window${teamMode ? " in team vs team mode" : ""}`, async ({ browser }) => {
    const { adminPage, page } = await openHostScreen(new Setup(browser));
    if (teamMode) {
      await adminPage.openSettings();
      await page.locator("#finalRoundTeamsInput").check();
      await adminPage.settingsButton.click();
    }
    await adminPage.finalRound.button.click();

    const rows = adminPage.finalRound.answers.slice(0, 5);
    const controls = [
      ...rows.flatMap((row) => [row.input, row.reveal, row.selector, row.submit]),
      adminPage.startTimerButton,
      adminPage.resetTimerButton,
      page.locator(teamMode ? "#finalRoundTeam1GivePointsButton" : "#finalRoundPointTotal2TotalText"),
    ];
    await expectToFit(page, [...controls, adminPage.startFinalRound2Button], HOST_SIZES);

    for (const row of rows) {
      await row.input.fill("Bibingka at puto bumbong");
      // An input saves 400 ms after the last key. Faster typing than a person can do may lose answers.
      await page.waitForTimeout(600);
    }
    // Player 2's rows show what player 1 said.
    await adminPage.startFinalRound2Button.click();
    await expect(page.locator("#alreadyAnswered4Button")).toBeVisible();

    // The host compares this text with the new answer, so it must not end with "...".
    await page.setViewportSize({ width: 1280, height: 650 });
    const partnerAnswers = page.locator("b", { hasText: "Bibingka at puto bumbong" });
    await expect(partnerAnswers).toHaveCount(5);
    expect(await partnerAnswers.evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length)).toBe(0);
    await expectToFit(
      page,
      [
        ...controls,
        adminPage.backToRound1FinalButton,
        adminPage.revealFirstRoundFinalButton,
        page.locator("#alreadyAnswered4Button"),
      ],
      HOST_SIZES
    );
  });
}

test("host sees a buzz without opening the buzzer panel", async ({ browser }) => {
  const s = new Setup(browser);
  const { adminPage, page } = await openHostScreen(s);
  const player = await s.addPlayer();
  await adminPage.startRoundOneButton.click();
  await new BuzzerPage(player.page).buzzerButton.click();

  await expectToFit(page, [adminPage.players.buzzed[0].name, adminPage.clearBuzzersButton], HOST_SIZES);
});
