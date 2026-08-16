export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  businessTimezone: process.env.BUSINESS_TIMEZONE ?? "Asia/Bahrain",
  // Supabase Storage (menu images). Service-role key is server-only, never sent to the client.
  supabaseUrl: process.env.SUPABASE_URL ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET ?? "menu-images",
  // Legacy Manus Forge vars, kept only so the unrelated base-template modules
  // (llm.ts, imageGeneration.ts, voiceTranscription.ts, map.ts, notification.ts,
  // heartbeat.ts, dataApi.ts) still type-check. None of these are wired into
  // any Dokan route or page — menu-image storage no longer uses Forge at all.
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
};
