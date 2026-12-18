import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
for(const [index,name] of ['desk','northstar','velogrid','statuteclock'].entries()){
  const root=fileURLToPath(new URL('../sites/'+name+'/',import.meta.url));
  const port=8170+index;
  createServer(async(req,res)=>{
    try{
      if(req.headers.host!=='127.0.0.1:'+port)throw Error();
      const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
      const file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));
      if(!file.startsWith(resolve(root)+sep))throw Error();
      const data=await readFile(file);
      res.writeHead(200,{'Content-Type':types[extname(file)]||'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
      res.end(data);
    }catch{res.writeHead(404);res.end()}
  }).listen(port,'127.0.0.1',()=>console.log(name,'http://127.0.0.1:'+port+'/#investigation'));
}
