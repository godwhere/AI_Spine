import { test, expect } from "./fixtures.mjs";

const nav = (page, name) => page.getByRole("navigation", { name: "工作台导航" }).getByRole("button", { name });
const templates = (page) => page.getByRole("list", { name: "模板列表", exact: true });
const panda = (page) => templates(page).getByRole("listitem", { name: "选择模板 功夫熊猫", exact: true });

test("template favorites survive reload and leave project storage unchanged", async ({ page, workbench }) => {
  const before = workbench.store.call("projects", "list");
  await expect(page.getByRole("heading", { name: "模板库", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "搜索模板", exact: true }).fill("功夫熊猫");
  await panda(page).click();
  const favorite = page.getByRole("button", { name: "收藏模板 功夫熊猫", exact: true });
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");

  await nav(page, /^收藏/).click();
  await expect(templates(page).getByRole("listitem")).toHaveCount(1);
  await expect(panda(page)).toBeVisible();

  await page.reload();
  await nav(page, /^收藏/).click();
  await expect(panda(page)).toBeVisible();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await favorite.click();
  await expect(page.getByText("还没有收藏的模板", { exact: true })).toBeVisible();
  expect(workbench.store.call("projects", "list")).toEqual(before);
});

test("the desktop gallery sits left of the animation and the resources opened below it", async ({ page }) => {
  await nav(page, /^模板库/).click();
  await expect(page.getByRole("button", { name: "三列图片视图", exact: true })).toHaveAttribute("aria-pressed", "true");
  const preview = page.getByRole("region", { name: "模板动画预览", exact: true });
  const related = page.getByRole("region", { name: "同模板资源", exact: true });
  const [galleryBox, previewBox, resourceBox] = await Promise.all([templates(page).boundingBox(), preview.boundingBox(), related.boundingBox()]);
  expect(galleryBox.x + galleryBox.width).toBeLessThan(previewBox.x);
  expect(resourceBox.x).toBe(previewBox.x);
  expect(resourceBox.y).toBeGreaterThan(previewBox.y + previewBox.height);

  await page.setViewportSize({ width: 639, height: 820 });
  await expect(templates(page)).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(related).toBeVisible();

  await templates(page).getByRole("listitem", { name: "选择模板 青牙重刃战士", exact: true }).click();
  await expect(related.getByText("还没有从此模板创建的资源", { exact: true })).toBeVisible();

  await panda(page).click();
  await related.getByRole("button", { name: "打开资源 隔离测试角色", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "资源名称", exact: true })).toHaveValue("隔离测试角色");
});
