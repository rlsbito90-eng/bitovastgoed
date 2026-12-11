import {createRoot} from 'react-dom/client';
import '../../src/index.css';
import DemoApp from './DemoApp';
const root=document.getElementById('root');if(!root)throw Error('Missing fixture root');createRoot(root).render(<DemoApp/>);
