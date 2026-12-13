// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import SellerPhotoGallery from './SellerPhotoGallery';
import {sellerPhoto,sellerPhotos} from './sellerDashboardContract';
const photo=(n:string)=>sellerPhoto.parse({id:'10000000-0000-4000-8000-00000000000'+n,titel:'Foto '+n,mime:'image/png',bytes:3,hoofdfoto:n==='1'});
describe('seller photo gallery',()=>{
 it('starts on cover and loads only selected photo; revokes previous URL',async()=>{
  const make=vi.fn().mockReturnValueOnce('blob:one').mockReturnValueOnce('blob:two'),revoke=vi.fn();
  const oldMake=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;URL.createObjectURL=make;URL.revokeObjectURL=revoke;
  try{const photos=[photo('2'),photo('1')];const load=vi.fn(async()=>new Blob(['abc'],{type:'image/png'}));const r=render(<SellerPhotoGallery releaseId="release" photos={photos} load={load} fallback={<p>Geen foto</p>}/>);await screen.findByAltText('Foto 1');expect(load).toHaveBeenCalledTimes(1);fireEvent.click(screen.getByRole('button',{name:'Vorige objectfoto'}));await screen.findByAltText('Foto 2');expect(revoke).toHaveBeenCalledWith('blob:one');r.unmount();expect(revoke).toHaveBeenCalledWith('blob:two')}finally{URL.createObjectURL=oldMake;URL.revokeObjectURL=oldRevoke}
 });
 it('fails closed on altered bytes',async()=>{render(<SellerPhotoGallery releaseId="release" photos={[photo('1')]} load={async()=>new Blob(['x'],{type:'image/png'})} fallback={<p>Geen foto</p>}/>);await screen.findByText('Geen foto');expect(screen.queryByRole('img')).toBeNull()});
 it('rejects storage URLs and duplicate manifests',()=>{expect(sellerPhoto.safeParse({...photo('1'),url:'https://example.invalid'}).success).toBe(false);expect(sellerPhotos.safeParse([photo('1'),photo('1')]).success).toBe(false)});
});
