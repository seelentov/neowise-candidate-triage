import { test, expect } from "@playwright/test";

for (const tag of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`failure ${tag} after success clears the previous draft`, async ({ page }) => {
    await page.goto("/");
    const message = page.locator("#message");
    const submit = page.getByRole("button", { name: "Разобрать заявку" });
    const draft = page.locator("#draft");

    await message.fill("Сколько стоит доставка?");
    await submit.click();
    await expect(page.locator("#topic")).toHaveText("Доставка");
    await expect(draft).toHaveValue(/\S/);
    await expect(draft).toBeVisible();

    await message.fill(`Сколько стоит доставка? ${tag}`);
    await submit.click();
    await expect(page.locator("#message-box")).toContainText("Разберите её вручную");
    await expect(draft).toHaveValue("");
    await expect(draft).toBeHidden();
    await expect(page.locator("#topic")).toHaveText("");
  });
}
