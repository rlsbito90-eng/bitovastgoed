// Editor is deliberately unavailable in the isolated read pilot.
export default {fetch:async()=>new Response(JSON.stringify({error:'not_available'}),{status:404,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}})};
