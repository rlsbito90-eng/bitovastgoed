import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['connect-external-v3/http-chain.test.ts'],environment:'node'}});
