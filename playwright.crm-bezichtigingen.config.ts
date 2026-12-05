import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./e2e/crm-bezichtigingen',timeout:30000,expect:{timeout:8000},workers:1,
 use:{baseURL:'http://127.0.0.1:4186',browserName:'chromium',headless:true},
 webServer:{command:'npx vite --config vite.crm-bezichtigingen.acceptance.config.ts',url:'http://127.0.0.1:4186/crm-bezichtigingen-acceptance/',reuseExistingServer:false,timeout:60000},
 reporter:[['list']]
});
