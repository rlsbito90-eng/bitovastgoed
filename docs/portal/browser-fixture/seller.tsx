import {createRoot} from 'react-dom/client';
import SellerMandate from '../../../portal/SellerMandate';
import '../../../portal/portal.css';
if(location.hostname!=='127.0.0.1')throw Error('Local acceptance only');
createRoot(document.getElementById('root')!).render(<SellerMandate token={location.hash.slice(1)}/>);
