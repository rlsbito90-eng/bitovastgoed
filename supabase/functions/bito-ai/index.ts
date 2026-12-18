// Disabled by default. Keep all secrets in the Edge runtime, not the client.
// Exact SDK version also used by the CRM preview-auth function.
import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { createBitoAiHandler } from "../_shared/bito-ai/http.mjs";

const production:Record<string,string> = {
 BITO_AI_EXPECTED_PROJECT_REF:"vyjocdlwfxrblusfngfq",
 BITO_AI_ALLOWED_ORIGINS:"https://bitovastgoed.vercel.app",
 BITO_AI_ROUTE_ENABLED:"true",
 BITO_AI_PAID_ENABLED:"true"
};
Deno.serve(createBitoAiHandler({
  getEnv: (name: string) => Deno.env.get(name) ?? (Deno.env.get("SUPABASE_URL")==="https://vyjocdlwfxrblusfngfq.supabase.co" ? production[name] : undefined),
  createClient,
}));
