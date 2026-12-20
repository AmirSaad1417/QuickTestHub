import {fileURLToPath} from 'node:url';
import {config} from './config/env.js';
import express from 'express';
import {db} from './lib/db.js';
import {originGuard} from './middleware/auth.js';
import {errorHandler} from './middleware/errors.js';
import {auth} from './modules/auth.js';
import {workspace} from './modules/workspace.js';
export const app=express();
app.disable('x-powered-by');
app.use((_req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");next()});
if(config.NODE_ENV==='production'){
 const root=fileURLToPath(new URL('../../client/dist/',import.meta.url));
 app.use((req,res,next)=>{
  if(/^\/api(?:\/|$)/i.test(req.path))return next();
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  next();
 });
 app.use('/assets',express.static(root+'assets',{index:false,redirect:false}));
 app.get(['/','/login','/register','/forgot-password','/signup','/app','/app/*path'],(_req,res)=>res.sendFile(root+'index.html'));
 app.get('/favicon.ico',(_req,res)=>res.sendFile(root+'favicon.ico'));
}
app.use(originGuard,express.json({limit:'1mb'}));
app.get('/api/health',async(_req,res)=>{await db.$queryRaw`SELECT 1`;res.json({data:{status:'ok',database:'connected'}})});
app.use('/api/auth',auth);
app.use('/api',workspace);
app.use((_req,res)=>res.status(404).json({error:{message:'Route not found'}}));
app.use(errorHandler);
