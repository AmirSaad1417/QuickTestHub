import type {RequestHandler} from 'express';
import {createHash,randomBytes} from 'node:crypto';
import {db} from '../lib/db.js';
import {config} from '../config/env.js';
import {HttpError} from './errors.js';
export const cookieName=config.NODE_ENV==='production'?'__Host-qth_session':'qth_session';
export const cookieOptions={httpOnly:true,secure:config.NODE_ENV==='production',sameSite:'strict' as const,path:'/'};
export const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export function cookieToken(header=''){return header.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)??''}
export async function newSession(userId:string){const token=randomBytes(32).toString('hex');await db.session.create({data:{tokenHash:digest(token),userId,expiresAt:new Date(Date.now()+8*60*60*1000)}});return token}
export const authenticate:RequestHandler=async(req,res,next)=>{
 const token=cookieToken(req.headers.cookie);if(!/^[a-f0-9]{64}$/.test(token))throw new HttpError(401,'Authentication required');
 const session=await db.session.findUnique({where:{tokenHash:digest(token)},include:{user:{select:{id:true,name:true,email:true}}}});
 if(!session||session.expiresAt<=new Date())throw new HttpError(401,'Session expired or invalid');
 res.locals.user=session.user;res.locals.tokenHash=session.tokenHash;next();
};
export const originGuard:RequestHandler=(req,res,next)=>{
 const origin=req.headers.origin;res.vary('Origin');
 if(origin&&origin!==config.FRONTEND_ORIGIN)throw new HttpError(403,'Origin not allowed');
 if(!['GET','HEAD','OPTIONS'].includes(req.method)&&origin!==config.FRONTEND_ORIGIN)throw new HttpError(403,'A trusted Origin header is required');
 if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Access-Control-Allow-Headers','Content-Type, If-Match, Idempotency-Key');res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS')}
 if(req.method==='OPTIONS'){res.sendStatus(204);return}next();
};
