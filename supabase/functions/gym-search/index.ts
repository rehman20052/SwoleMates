// The Google key and Supabase service role key must be configured as secrets.
// The database reservation is mandatory: an unavailable counter fails closed.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const googleKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const authorization = request.headers.get("Authorization");
  if (!url || !serviceKey || !googleKey) return json({ error: "Search is unavailable" }, 503);
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in to search" }, 401);
  try {
    const auth = await fetch(`${url}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: authorization } });
    if (!auth.ok) return json({ error: "Sign in to search" }, 401);
    const user = await auth.json();
    if (typeof user.id !== "string") return json({ error: "Sign in to search" }, 401);
    const body = await request.json();
    const query = typeof body.query === "string" ? body.query.trim() : "";
    const { latitude, longitude } = body;
    if (query.length < 3 || query.length > 100 || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return json({ error: "Invalid search" }, 400);
    const reservation = await fetch(`${url}/rest/v1/rpc/reserve_gym_search`, {
      method: "POST", headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_user_id: user.id }),
    });
    if (!reservation.ok) return json({ error: "Search is unavailable" }, 503);
    if (await reservation.json() !== true) return json({ error: "Daily search limit reached" }, 429);
    const result = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": googleKey,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location" },
      body: JSON.stringify({ textQuery: query, includedType: "gym", maxResultCount: 8,
        locationBias: { circle: { center: { latitude, longitude }, radius: 40000 } } }),
    });
    if (!result.ok) return json({ error: "Gym search is unavailable" }, 502);
    const data = await result.json();
    return json({ places: data.places ?? [] });
  } catch {
    return json({ error: "Search is unavailable" }, 503);
  }
});
