import {config} from '../config/env.js';
import {isIP} from 'node:net';
import {Router} from 'express';
import {rateLimit,ipKeyGenerator} from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import {z} from 'zod';
import {db} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';
import {authenticate,cookieName,cookieOptions,cookieToken,digest,newSession} from '../middleware/auth.js';
const credentials=z.object({email:z.email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(8).refine(v=>Buffer.byteLength(v,'utf8')<=72,'Password exceeds 72 bytes')});
const register=credentials.extend({name:z.string().trim().min(1).max(120)}).strict();
const safeUser={id:true,name:true,email:true} as const;
export const auth=Router();
// Railway's public edge supplies X-Real-IP. Do not trust arbitrary forwarded chains.
const limit=rateLimit({
 keyGenerator(req){
  const edge=config.NODE_ENV==='production'&&process.env.RAILWAY_SERVICE_ID?req.get('X-Real-IP'):undefined;
  return ipKeyGenerator(edge&&isIP(edge)?edge:req.socket.remoteAddress??'unknown');
 },windowMs:15*60*1000,limit:20,standardHeaders:'draft-7',legacyHeaders:false,message:{error:{message:'Too many authentication attempts. Try again later.'}}});
auth.post('/register',limit,async(req,res)=>{
 const value=register.parse(req.body);const passwordHash=await bcrypt.hash(value.password,12);
 const user=await db.user.create({data:{name:value.name,email:value.email,passwordHash},select:safeUser});
 res.status(201).json({data:user});
});
auth.post('/login',limit,async(req,res)=>{
 const value=credentials.strict().parse(req.body);const user=await db.user.findUnique({where:{email:value.email}});
 // A valid fixed cost-12 hash keeps unknown-account checks on the same bcrypt path.
 const valid=await bcrypt.compare(value.password,user?.passwordHash??'$2b$12$C6UzMDM.H6dfI/f/IKcEe.5CwR7w8xfF4nY3J86ZCwXYE7rR0h6eK');
 if(!user||!valid)throw new HttpError(401,'Invalid email or password');
 const old=cookieToken(req.headers.cookie);if(old)await db.session.deleteMany({where:{tokenHash:digest(old)}});
 const token=await newSession(user.id);res.cookie(cookieName,token,{...cookieOptions,maxAge:8*60*60*1000});res.json({data:{id:user.id,name:user.name,email:user.email}});
});
auth.get('/me',authenticate,(_req,res)=>res.json({data:res.locals.user}));
auth.post('/logout',authenticate,async(_req,res)=>{await db.session.deleteMany({where:{tokenHash:res.locals.tokenHash}});res.clearCookie(cookieName,cookieOptions);res.json({data:null})});
