import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
/** Throw from a handler to answer with a specific status and message. */
export class HttpError extends Error { constructor(public status:number, message:string){ super(message); } }
export function errors(err:unknown,_req:Request,res:Response,_next:NextFunction){ if(err instanceof HttpError)return res.status(err.status).json({error:err.message}); console.error(err); if(err instanceof ZodError)return res.status(400).json({error:"Validation failed",details:err.flatten()}); if((err as any)?.code==="P2002")return res.status(409).json({error:"That record already exists"}); if((err as any)?.code==="P2025")return res.status(404).json({error:"Record not found"}); if(err instanceof Error)return res.status(400).json({error:err.message}); return res.status(500).json({error:"Unexpected server error"}); }
