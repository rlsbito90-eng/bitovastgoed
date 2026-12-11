import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react-swc';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('.',import.meta.url));
export default defineConfig({root,base:'./',plugins:[react()],resolve:{alias:{'@':resolve(root,'../../src')}},build:{outDir:resolve(root,'dist'),emptyOutDir:true},server:{host:'127.0.0.1'}});
