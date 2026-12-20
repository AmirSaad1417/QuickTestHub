import 'dotenv/config';
import {z} from 'zod';
const schema=z.object({DATABASE_URL:z.string().startsWith('file:'),PORT:z.coerce.number().int().min(1).max(65535).default(4000),FRONTEND_ORIGIN:z.url().default('http://127.0.0.1:5174'),NODE_ENV:z.enum(['development','test','production']).default('development')});
export const config=schema.parse(process.env);
if(new URL(config.FRONTEND_ORIGIN).origin!==config.FRONTEND_ORIGIN)throw Error('FRONTEND_ORIGIN must be an exact origin without a path');
if(config.NODE_ENV==='production'&&!config.FRONTEND_ORIGIN.startsWith('https://'))throw Error('Production requires an HTTPS frontend origin');
