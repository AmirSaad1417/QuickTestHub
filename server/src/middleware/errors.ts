import type {ErrorRequestHandler} from 'express';
import {Prisma} from '@prisma/client';
import {ZodError} from 'zod';
export class HttpError extends Error {constructor(public status:number,message:string){super(message)}}
export const errorHandler:ErrorRequestHandler=(error:unknown,_req,res,_next)=>{
 if(error instanceof ZodError){res.status(400).json({error:{message:'Invalid request',issues:error.issues.map(i=>({path:i.path.join('.'),message:i.message}))}});return}
 if(error instanceof HttpError){res.status(error.status).json({error:{message:error.message}});return}
 if(error instanceof Prisma.PrismaClientKnownRequestError){const status=error.code==='P2025'?404:['P2002','P2003','P2014','P2034'].includes(error.code)?409:500;res.status(status).json({error:{message:status===404?'Record not found':status===409?'Record conflict or protected relationship':'Database operation failed'}});return}
 if(typeof error==='object'&&error!==null&&'status' in error&&(error.status===400||error.status===413)){res.status(error.status).json({error:{message:'Invalid or oversized JSON request'}});return}
 console.error('Request failed',error instanceof Error?error.name:'UnknownError');res.status(500).json({error:{message:'Internal server error'}});
};
