/** What a search engine or a link preview reads: the sitemap, robots.txt and the preview image. */
import { expect, test } from "@playwright/test"

test("robots.txt names the sitemap, and every page in it exists under its own canonical address", async ({
  request,
}) => {
  const robots = await (await request.get("/robots.txt")).text()
  expect(robots).toContain("Sitemap: https://prosemeter.com/sitemap.xml")

  const xml = await (await request.get("/sitemap.xml")).text()
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!)
  expect(urls.length).toBeGreaterThan(3)
  for (const url of urls) {
    const page = await request.get(new URL(url).pathname)
    expect(page.status(), url).toBe(200)
    expect(await page.text()).toContain(`<link rel="canonical" href="${url}"`)
  }
})

test("the preview image the pages name is there", async ({ page, request }) => {
  await page.goto("/")
  const image = await page.locator('meta[property="og:image"]').getAttribute("content")
  const response = await request.get(new URL(image!).pathname)
  expect(response.headers()["content-type"]).toBe("image/png")
})
