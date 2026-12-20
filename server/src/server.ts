import {config} from './config/env.js';
import {db} from './lib/db.js';
import {app} from './app.js';
await db.$connect();
const server=app.listen(config.PORT,'127.0.0.1',()=>console.log(`QuickTestHub API: http://127.0.0.1:${config.PORT}`));
const shutdown=()=>server.close(()=>{void db.$disconnect().then(()=>process.exit(0))});
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
