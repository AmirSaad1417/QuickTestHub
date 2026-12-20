import 'dotenv/config';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const url=process.env.DATABASE_URL;
if(!url?.startsWith('file:'))throw Error('DATABASE_URL must be a SQLite file URL');
const path=resolve('prisma',url.slice(5).split('?')[0]);
if(!existsSync(path)){mkdirSync(dirname(path),{recursive:true});const database=new DatabaseSync(path);database.close();}
