// Disabled by default. Keep all secrets in the Edge runtime, not the client.
// Exact SDK version also used by the CRM preview-auth function.
import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { createBitoAiHandler } from "../_shared/bito-ai/http.mjs";

Deno.serve(createBitoAiHandler({
  getEnv: (name: string) => Deno.env.get(name),
  createClient,
}));
