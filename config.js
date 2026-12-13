// Fill these in (see README.md). All three services have a free tier.
window.CONFIG = {
  // https://www.themoviedb.org/settings/api  ->  "API Key (v3 auth)"
  TMDB_KEY: "75088ca95bace5743603d06f3cdccba7",

  // Supabase -> Project Settings -> API. Leave both empty to run in
  // "this browser only" mode (no sharing between your phones).
  SUPABASE_URL: "https://lhztpupsvilbewiodinx.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_6avEfAl2bAJG8HXGcQaR6g_2SugShsH",

  // Notifications (optional, see README "Notifications"): the PUBLIC key from
  // `npx web-push generate-vapid-keys`. Never put the private key here.
  PUSH_KEY: "BE6apdUt8Yl6xs_J4YtZJ_gbTFfFKGjLZ1dW5x6HNoC3Q2gk6kDOfhGNQgdv7K_ABLL75ZzKZj35PayNX4i9WiQ",

  // The Map tab (see README "Map"): a Google Maps browser key, locked to this site in Google Cloud.
  // MAP_ID: Google Maps Platform -> Map management. Without one, Google's demo map is used (fine for trying it).
  MAPS_KEY: "AIzaSyBUQKvklLVFdIKTp1Q6wCpfEs9MKeKGmyQ",
  MAP_ID: "e9f3c35b71b84844ecef2315",
};
