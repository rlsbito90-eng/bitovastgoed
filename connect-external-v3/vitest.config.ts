import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['connect-external-v3/http-chain.test.ts','connect-external-v3/buyer-bid-chain.test.ts','connect-external-v3/private-storage-adapter.test.ts'],fileParallelism:false,environment:'node'}});
