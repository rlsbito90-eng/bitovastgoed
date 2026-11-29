import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./e2e/crm-prioriteit',
 timeout:20000,
 expect:{timeout:8000},
 workers:1,
 use:{baseURL:'http://127.0.0.1:4178',browserName:'chromium',headless:true},
 webServer:{command:'npx vite --config vite.crm-prioriteit.acceptance.config.ts',url:'http://127.0.0.1:4178/crm-prioriteit-acceptance/',reuseExistingServer:false,timeout:60000},
 reporter:[['list']]
});
