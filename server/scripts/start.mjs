import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {statSync} from 'node:fs';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
await import('dotenv/config');
if(process.env.RAILWAY_SERVICE_ID){
 if(process.env.NODE_ENV!=='production'||process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||
    process.env.DATABASE_URL!=='file:/data/quicktesthub.db'||process.env.EVIDENCE_DIR!=='/data/evidence'||
    !statSync('/data').isDirectory())throw Error('Expected the persistent /data volume and production paths');
}
await import('../dist/config/env.js');
await import('./init-db.mjs');
execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{stdio:'inherit'});
await import('../dist/server.js');
