import { expect, test } from "@playwright/test";
import { brandDishName, brandOrderAddress } from "../../src/lib/orders";

test.describe("Personalizzazione URL", () => {
  test("?nome&indirizzo&colore: brand applicato, demo bar nascosta, nessun residuo, mobile senza overflow", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto("/?nome=Pizzeria%20Test&indirizzo=Via%20Roma%201,%20Monza&colore=%232F6B4F");

    await expect(page.getByRole("heading", { level: 1, name: "Pizzeria Test" })).toBeVisible();
    await expect(page.getByText("Via Roma 1, Monza")).toBeVisible();
    await expect(page.getByText("Modalità Demo Live")).toHaveCount(0);

    // Nessun residuo di altri locali nel testo visibile.
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toMatch(/o['’]?\s*piennolo/i);
    expect(bodyText).not.toContain("Legnano");

    // Funzioni di sostituzione brand coerenti con i testi mostrati.
    expect(brandDishName("O'Piennolo Special", "Pizzeria Test")).toBe("Pizza Pizzeria Test Special");
    expect(brandOrderAddress("Via Roma 1, Legnano", "Via Roma 1, Monza")).toBe("Via Roma 1, Monza");

    // Colore brand applicato come variabile CSS.
    const brand = await page.locator(".pn-root").evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--brand").trim(),
    );
    expect(brand.toLowerCase()).toBe("#2f6b4f");

    // Nessun overflow orizzontale a 390 px.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Nessun errore in console.
    expect(errors).toEqual([]);
  });

  test("senza parametri: barra demo visibile", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Modalità Demo Live")).toBeVisible();
  });
});
