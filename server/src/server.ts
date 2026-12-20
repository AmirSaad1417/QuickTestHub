import {config} from './config/env.js';
import {db} from './lib/db.js';
import {app} from './app.js';
await db.$connect();
const host=config.NODE_ENV==='production'?'0.0.0.0':'127.0.0.1';
const server=app.listen(config.PORT,host,()=>console.log(`QuickTestHub API: http://${host}:${config.PORT}`));
const shutdown=()=>server.close(()=>{void db.$disconnect().then(()=>process.exit(0))});
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
