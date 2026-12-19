/**
 * The sitemap, built from the same collection the research pages are, so a new study is listed the
 * moment it has a page.
 */
import type { APIRoute } from "astro"
import { getCollection } from "astro:content"

export const GET: APIRoute = async ({ site }) => {
  const studies = await getCollection("research")
  const paths = ["/", "/use/", "/research/", ...studies.map((study) => `/research/${study.data.slug}/`)]
  const urls = paths.map((path) => `  <url><loc>${new URL(path, site).href}</loc></url>`)
  const body = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
    ``,
  ].join("\n")
  return new Response(body, { headers: { "Content-Type": "application/xml" } })
}
