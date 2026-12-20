import {resolve,dirname,basename} from 'node:path';
import type {Server} from 'node:http';

// The normal server never registers an evaluation listener.
let evaluation:Server|undefined;
export function registerEvaluation(server:Server){
 const dir=dirname((process.env.DATABASE_URL??'').slice(5));
 const address=server.address();
 if(process.env.NODE_ENV!=='development'||process.env.AI_TESTING_MODE!=='true'||!process.send||
  !address||typeof address==='string'||address.address!=='127.0.0.1'||
  dirname(dir).replaceAll('\\','/')!==resolve('../.local-team-backup/phase142/scratch').replaceAll('\\','/')||
  !/^qth-eval-[\w-]{6}$/.test(basename(dir))||process.env.DATABASE_URL!=='file:'+dir+'/synthetic.db'||
  process.env.EVIDENCE_DIR!==dir+'/proof')throw new Error('Isolated evaluation required');
 evaluation=server;
}
export function evaluationActive(){
 return !!evaluation?.listening&&process.connected&&process.env.NODE_ENV==='development'&&process.env.AI_TESTING_MODE==='true';
}
