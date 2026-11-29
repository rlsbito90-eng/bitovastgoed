import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({
 plugins:[react()],
 resolve:{alias:[
  {find:'@/hooks/useDataStore',replacement:path.resolve(__dirname,'crm-prioriteit-acceptance/store.tsx')},
  {find:'@',replacement:path.resolve(__dirname,'src')}
 ]},
 server:{host:'127.0.0.1',port:4178,strictPort:true}
});
