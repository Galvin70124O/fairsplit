import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

/** Throw from a handler to answer with a specific status and message. */
export class HttpError extends Error { constructor(public status:number, message:string){ super(message); } }

/**
 * Turns errors into JSON responses that never include a stack trace or internal details.
 * Known cases keep a useful message; anything unexpected (Prisma, programming errors) becomes a generic 500
 * and is logged on the server only. Expected 4xx responses are not logged as errors.
 */
export function errors(err:unknown,_req:Request,res:Response,_next:NextFunction){
  const e=err as any;
  if(err instanceof HttpError)return res.status(err.status).json({error:err.message});
  if(err instanceof ZodError)return res.status(400).json({error:"Validation failed",details:err.flatten()});
  if(e?.type==="entity.too.large")return res.status(413).json({error:"Request body is too large"});
  if(e?.type==="entity.parse.failed")return res.status(400).json({error:"Request body isn't valid JSON"});
  if(e?.code==="P2002")return res.status(409).json({error:"That record already exists"});
  if(e?.code==="P2025")return res.status(404).json({error:"Record not found"});
  // Plain Errors are the app's own validation messages (e.g. calculateSplit: "Exact amounts must equal…").
  if(err instanceof Error&&err.constructor===Error)return res.status(400).json({error:err.message});
  console.error(err);
  return res.status(500).json({error:"Unexpected server error"});
}
