"""Collect a bounded set of Google Maps business listings with Playwright.

Google Maps is a dynamic interface, so results and fields can change. This
script reports the listings it can reach; it does not promise a complete city
directory or verify that a business truly has no website.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from urllib.parse import quote, urljoin

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright


PROJECT_ROOT = Path(__file__).resolve().parent
DEFAULT_OUTPUT = PROJECT_ROOT / "leads" / "qualified_leads.json"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Raccoglie attività visibili in Google Maps con o senza sito indicato."
    )
    parser.add_argument("query", help="Ricerca, ad esempio: 'ristoranti Milano'")
    parser.add_argument(
        "mode",
        choices=("without_site", "with_site"),
        help="Seleziona attività senza sito indicato oppure con sito indicato.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=100,
        help="Numero massimo di schede da esaminare (predefinito: 100).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"File JSON di destinazione (predefinito: {DEFAULT_OUTPUT}).",
    )
    args = parser.parse_args()
    if args.limit < 1:
        parser.error("--limit deve essere maggiore di zero")
    return args


def collect_listing_links(page, limit: int) -> list[dict[str, str]]:
    """Scroll the Maps results feed and return distinct place links."""
    feed = page.locator('div[role="feed"]')
    feed.wait_for(state="visible", timeout=20_000)
    found: dict[str, dict[str, str]] = {}
    unchanged_rounds = 0

    while len(found) < limit and unchanged_rounds < 3:
        previous_count = len(found)
        for link in feed.locator('a[href*="/maps/place/"]').all():
            href = link.get_attribute("href")
            if not href:
                continue
            href = urljoin("https://www.google.com", href)
            if href in found:
                continue
            try:
                label = (link.get_attribute("aria-label") or link.inner_text()).strip()
            except PlaywrightError:
                label = ""
            found[href] = {"url": href, "name": label or "Attività senza nome"}
            if len(found) >= limit:
                break

        if len(found) > previous_count:
            unchanged_rounds = 0
        else:
            unchanged_rounds += 1
        feed.evaluate("element => element.scrollTo(0, element.scrollHeight)")
        page.wait_for_timeout(1_200)

    return list(found.values())


def read_place_details(page, listing: dict[str, str]) -> dict[str, object]:
    """Open one place and read the website and category when available."""
    page.goto(listing["url"], wait_until="domcontentloaded", timeout=30_000)
    try:
        page.locator("h1").first.wait_for(state="visible", timeout=8_000)
        name = page.locator("h1").first.inner_text().strip() or listing["name"]
    except PlaywrightTimeoutError:
        name = listing["name"]

    website_link = page.locator('a[data-item-id="authority"]').first
    website = website_link.get_attribute("href") if website_link.count() else ""
    # Google Maps changed the generated part of this action name; match the
    # stable category suffix instead of the old component identifier.
    category_button = page.locator('button[jsaction*="category"]').first
    try:
        category_button.wait_for(state="visible", timeout=5_000)
        category = category_button.inner_text().strip()
    except PlaywrightTimeoutError:
        category = ""

    return {
        "name": name,
        "category": category or "Categoria non disponibile",
        "website": website or "",
        "has_website": bool(website),
        "maps_url": listing["url"],
    }


def run_scraper(query: str, mode: str, limit: int, output_path: Path) -> int:
    search_url = f"https://www.google.com/maps/search/{quote(query, safe='')}"
    output_path = output_path.expanduser().resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    results: list[dict[str, object]] = []
    failures = 0
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        try:
            page = browser.new_page(locale="it-IT")
            page.goto(search_url, wait_until="domcontentloaded", timeout=45_000)
            try:
                page.get_by_role("button", name="Accetta tutto").click(timeout=1_500)
            except PlaywrightTimeoutError:
                pass

            listings = collect_listing_links(page, limit)
            print(f"Schede Maps raccolte: {len(listings)} (limite: {limit}).")

            for index, listing in enumerate(listings, start=1):
                try:
                    data = read_place_details(page, listing)
                except (PlaywrightError, OSError) as error:
                    failures += 1
                    print(
                        f"Avviso: impossibile leggere la scheda {index} "
                        f"({listing['name']}): {error}",
                        file=sys.stderr,
                    )
                    continue

                matches = data["has_website"] == (mode == "with_site")
                if matches:
                    results.append(data)
                    stato = "con sito" if data["has_website"] else "senza sito indicato"
                    print(f"[{len(results)}] {data['name']} — {data['category']} ({stato})")

                # Give the Maps interface a short pause between place requests.
                time.sleep(0.4)
        finally:
            browser.close()

    output_path.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Completato: {len(results)} attività salvate in {output_path}. "
        f"Schede non lette: {failures}. I risultati sono limitati alle schede trovate."
    )
    return 0


if __name__ == "__main__":
    arguments = parse_args()
    try:
        raise SystemExit(
            run_scraper(arguments.query, arguments.mode, arguments.limit, arguments.output)
        )
    except PlaywrightError as error:
        print(
            f"Errore Playwright: {error}\n"
            "Controlla che Playwright e Chromium siano installati per lo stesso Python.",
            file=sys.stderr,
        )
        raise SystemExit(1) from error
