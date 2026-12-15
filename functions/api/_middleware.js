const CORS_HEADERS = {
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400"
};

export async function onRequest(context) {
    const request = context.request;
    const origin = request.headers.get("Origin") || "";

    // Reflect the requesting origin instead of a wildcard (*). Same-origin
    // requests (the default for Cloudflare Pages) need no CORS header at all.
    // Only reflect known, same-site origins; never echo back arbitrary origins.
    if (origin && origin.endsWith(".pages.dev")) {
        CORS_HEADERS["Access-Control-Allow-Origin"] = origin;
    }

    if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const response = await context.next();
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(CORS_HEADERS)) {
        if (value) headers.set(key, value);
    }

    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
    });
}
