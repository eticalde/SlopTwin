import AxeBuilder from "@axe-core/playwright";
import { test } from "@playwright/test";
import { openTwin } from "./twin";

// Solo informa: la app todavía tiene problemas conocidos de accesibilidad y esta prueba no la frena.
test("revisión de accesibilidad de la vista inicial", async ({ page }, testInfo) => {
  await openTwin(page, "/?paused");
  const { violations } = await new AxeBuilder({ page }).analyze();
  await testInfo.attach("axe.json", { body: JSON.stringify(violations, null, 2), contentType: "application/json" });
  for (const v of violations) {
    testInfo.annotations.push({ type: `axe ${v.impact}`, description: `${v.id}: ${v.nodes.length} elementos. ${v.help}` });
  }
});
