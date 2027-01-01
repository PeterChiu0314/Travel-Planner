const cacheHeaders = {
  "Cache-Control": "public, max-age=300",
  "Vercel-CDN-Cache-Control": "s-maxage=86400, stale-while-revalidate=86400",
};

function unsplashUrl(value, host) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === host && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function coverFromPhoto(photo) {
  const image = unsplashUrl(photo?.urls?.raw, "images.unsplash.com");
  const author = unsplashUrl(photo?.user?.links?.html, "unsplash.com");
  const name = photo?.user?.name?.trim();
  if (!image || !author || !name) return null;
  image.searchParams.set("auto", "format");
  image.searchParams.set("w", "1920");
  image.searchParams.set("q", "85");
  author.searchParams.set("utm_source", "travel_studio");
  author.searchParams.set("utm_medium", "referral");
  return { image: image.href, author: name, authorUrl: author.href };
}

export default async function overviewCover(request, response) {
  return serveOverviewCover(request, response, process.env.UNSPLASH_ACCESS_KEY);
}

export async function serveOverviewCover(request, response, configuredKey) {
  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET" }).end();
    return;
  }
  const query = new URL(request.url, "http://localhost").searchParams.get("q");
  const destination = query?.trim().replace(/\s+/g, " ");
  const accessKey = configuredKey?.trim();
  if (!destination || destination.length > 100 || !accessKey) {
    response.writeHead(204, { "Cache-Control": "no-store" }).end();
    return;
  }

  const search = new URL("https://api.unsplash.com/search/photos");
  search.search = new URLSearchParams({ query: destination, orientation: "landscape", content_filter: "high", per_page: "5" });
  try {
    const result = await fetch(search, {
      headers: { Authorization: `Client-ID ${accessKey}`, "Accept-Version": "v1" },
      signal: AbortSignal.timeout(4000),
    });
    if (!result.ok) throw new Error("Unsplash search unavailable");
    const { results } = await result.json();
    const cover = results.map(coverFromPhoto).find(Boolean);
    if (!cover) {
      response.writeHead(204, cacheHeaders).end();
      return;
    }
    response.writeHead(200, { ...cacheHeaders, "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(cover));
  } catch {
    response.writeHead(503, { "Cache-Control": "no-store" }).end();
  }
}
