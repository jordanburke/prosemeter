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

test("every internal link answers 200 without a redirect", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text()
  const pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname)
  const links = new Set<string>()
  for (const path of pages) {
    const html = await (await request.get(path)).text()
    for (const [, href] of html.matchAll(/href="(\/[^"#?]*)/g)) if (!/\.[a-z]+$/.test(href!)) links.add(href!)
  }
  expect(links.size).toBeGreaterThan(3)
  for (const href of links) {
    expect(href, `${href} should end in a slash, which is how Cloudflare Pages serves it`).toMatch(/\/$/)
    const response = await request.get(href, { maxRedirects: 0 })
    expect(response.status(), href).toBe(200)
  }
})

test("a path with no page gets the site's own 404 page", async ({ request }) => {
  // Without a 404.html, Cloudflare Pages answers every unknown path with the home page and a 200.
  const response = await request.get("/no-such-page/", { maxRedirects: 0 })
  expect(response.status()).toBe(404)
  expect(await response.text()).toContain("<h1>Page not found</h1>")
})
