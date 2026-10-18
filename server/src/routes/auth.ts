import { createRouter } from "../lib/router.js"; import { z } from "zod"; import bcrypt from "bcryptjs"; import jwt from "jsonwebtoken"; import { prisma } from "../lib/prisma.js"; import { requireAuth } from "../middleware/auth.js";
export const authRouter=createRouter(); const credentials=z.object({name:z.string().min(2).max(80).optional(),email:z.string().email(),password:z.string().min(8).max(128)});
const token=(userId:string)=>jwt.sign({userId},process.env.JWT_SECRET||"development-secret",{expiresIn:"7d"});
const publicUser={id:true,name:true,email:true,currency:true,upiId:true,createdAt:true} as const;
authRouter.post("/register",async(req,res)=>{const d=credentials.extend({name:z.string().min(2).max(80)}).parse(req.body); const user=await prisma.user.create({data:{name:d.name,email:d.email.toLowerCase(),passwordHash:await bcrypt.hash(d.password,12)},select:{id:true,name:true,email:true,currency:true}}); res.status(201).json({user,token:token(user.id)});});
authRouter.post("/login",async(req,res)=>{const d=credentials.pick({email:true,password:true}).parse(req.body);const user=await prisma.user.findUnique({where:{email:d.email.toLowerCase()}});if(!user || !(await bcrypt.compare(d.password,user.passwordHash)))return res.status(401).json({error:"Invalid email or password"});res.json({user:{id:user.id,name:user.name,email:user.email,currency:user.currency},token:token(user.id)});});
authRouter.get("/me",requireAuth,async(req,res)=>res.json(await prisma.user.findUnique({where:{id:req.auth!.userId},select:publicUser})));

/** UPI virtual payment address: "name@handle", e.g. "priya.nair@okhdfcbank". */
export const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
const profile=z.object({
  name:z.string().trim().min(2,"Name must be at least 2 characters").max(80),
  upiId:z.union([z.literal(""),z.string().trim().regex(UPI_ID,"Enter a UPI ID like name@bank")]).optional(),
});
authRouter.patch("/me",requireAuth,async(req,res)=>{
  const d=profile.parse(req.body);
  res.json(await prisma.user.update({where:{id:req.auth!.userId},data:{name:d.name,...(d.upiId!==undefined&&{upiId:d.upiId?d.upiId.toLowerCase():null})},select:publicUser}));
});
authRouter.post("/password",requireAuth,async(req,res)=>{
  const d=z.object({currentPassword:z.string().min(1),newPassword:z.string().min(8,"Use at least 8 characters").max(128)}).parse(req.body);
  const user=await prisma.user.findUnique({where:{id:req.auth!.userId}});
  if(!user||!(await bcrypt.compare(d.currentPassword,user.passwordHash)))return res.status(400).json({error:"Your current password is incorrect"});
  if(d.currentPassword===d.newPassword)return res.status(400).json({error:"Choose a password you haven't used here"});
  await prisma.user.update({where:{id:user.id},data:{passwordHash:await bcrypt.hash(d.newPassword,12)}});
  res.status(204).end();
});
