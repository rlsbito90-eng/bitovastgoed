import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "portal/**/*.{test,spec}.{ts,tsx}", "connect-crm-hosting/production-server.test.ts", "src/lib/matching/bitoStandardScoringReview.test.mjs", "src/lib/matching/bitoSellerIdentityReview.test.mjs", "src/lib/matching/bitoSupplementalIntegrationReview.test.mjs", "src/lib/matching/bitoWeightSimulationReview.test.mjs", "src/lib/matching/bitoV2WorkflowPreview.test.mjs", "src/lib/matching/bitoV2TransactionalReview.test.mjs", "src/lib/matching/bitoV2CorrectionReview.test.mjs", "src/lib/matching/bitoV2RuntimeEndpointReview.test.mjs", "src/lib/matching/bitoV2ClientPolicyReview.test.mjs", "src/lib/matching/bitoV2CommandClientReview.test.mjs", "src/lib/matching/bitoV2PreviewRuntimeReview.test.mjs", "src/lib/matching/bitoNativeScopedReadReview.test.mjs"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
