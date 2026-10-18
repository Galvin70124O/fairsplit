import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
export function requireAuth(req: Request,res:Response,next:NextFunction){
 const token=req.headers.authorization?.replace("Bearer ","");
 if(!token) return res.status(401).json({error:"Authentication required"});
 try { req.auth=jwt.verify(token,process.env.JWT_SECRET || "development-secret") as never; next(); } catch { return res.status(401).json({error:"Invalid or expired session"}); }
}
