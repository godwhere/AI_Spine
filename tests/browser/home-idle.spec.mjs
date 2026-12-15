import { test, expect, showResources } from "./fixtures.mjs";
import { homeIdleFixture } from "../support/production-fixture.mjs";

async function openCharacter(page) {
  await showResources(page);
  await page.getByRole("button", { name: "新建角色", exact: true }).click();
}

test("home idle is opt-in, retains identity, can be undone and survives draft reload", async ({ page }, testInfo) => {
  await openCharacter(page);
  const identity = page.getByLabel("制作计划：身份与服装");
  await identity.fill("莲，浅紫长发，金莲发饰");
  const usePlan = page.getByRole("button", { name: "使用首页待机计划" });
  await expect(usePlan).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("home-idle.png") });
  await usePlan.click();
  await expect(page.getByLabel("计划 idle 时长")).toHaveValue("9.6");
  await expect(page.getByLabel("计划 attack 时长")).toHaveCount(0);
  await expect(identity).toHaveValue("莲，浅紫长发，金莲发饰");
  await page.getByRole("button", { name: "撤销骨架修改" }).click();
  await expect(page.getByLabel("计划 attack 时长")).toBeVisible();
  await usePlan.click();
  await page.getByRole("button", { name: "返回资源", exact: true }).click();
  await page.reload();
  await openCharacter(page);
  await page.getByRole("button", { name: /继续 新角色/ }).click();
  await expect(page.getByLabel("计划 idle 循环")).toBeChecked();
  await expect(page.getByLabel("计划 idle 时长")).toHaveValue("9.6");
  await expect(page.getByLabel("计划 death 时长")).toHaveCount(0);
});

test("a reviewed binding can preview, persist and undo a local home idle", async ({ page, workbench }) => {
  const doc = homeIdleFixture();
  workbench.store.call("drafts", "save", [doc]);
  const stored = () => workbench.store.call("drafts", "get", [doc.id]).document.motions[0].origin;
  await openCharacter(page);
  await page.getByRole("button", { name: /继续 Home idle fixture/ }).click();
  await page.getByRole("button", { name: /动作与关键帧/ }).click();
  const button = page.getByRole("button", { name: "生成本地待机初稿" });
  await button.click();
  await expect(page.getByText(/已生成可撤销的本地待机初稿。保留默认眼神/)).toBeVisible();
  await expect.poll(stored).toBe("procedural-draft");
  const preview = page.locator(".rig-stage-toolbar").getByRole("button", { name: /更新动画预览|^动画预览$/ });
  await preview.click();
  const bones = page.getByRole("button", { name: "显示骨骼" });
  await expect(bones).toHaveAttribute("aria-pressed", "false");
  const canvas = page.locator("[data-rig-preview] .spine-canvas");
  await expect(canvas).toBeVisible();
  const pixels = () => canvas.evaluate((c) => c.toDataURL());
  const before = await pixels();
  await bones.click();
  await expect(bones).toHaveAttribute("aria-pressed", "true");
  await expect.poll(pixels).not.toEqual(before);
  await bones.click();
  await expect(bones).toHaveAttribute("aria-pressed", "false");
  await expect.poll(stored).toBe("procedural-draft");
  await expect(button).toHaveCount(0);
  await page.getByRole("button", { name: "撤销骨架修改" }).click();
  await expect(button).toBeVisible();
  await expect.poll(stored).toBe("manual-placeholder");
});
