import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({
 plugins:[react(),{name:'mock-viewing-api-panels',enforce:'pre',resolveId(source,importer){if(importer?.endsWith('/BezichtigingRondgang.tsx')&&['./BezichtigingBijlagen','./BezichtigingAanwezigen'].includes(source))return path.resolve(__dirname,'crm-bezichtigingen-acceptance/mock-panel.tsx');}}],
 resolve:{alias:{'@':path.resolve(__dirname,'src')}},
 server:{host:'127.0.0.1',port:4186,strictPort:true}
});
