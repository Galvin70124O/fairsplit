import { createRouter } from "../lib/router.js"; import { z } from "zod"; import { prisma } from "../lib/prisma.js"; import { requireAuth } from "../middleware/auth.js"; import { groupBalances, optimizeSettlements, toCents } from "../lib/money.js"; import { notify, rupees } from "../lib/notify.js";
export const groupsRouter=createRouter(); groupsRouter.use(requireAuth);
async function member(groupId:string,userId:string){return prisma.groupMember.findUnique({where:{groupId_userId:{groupId,userId}}});}
groupsRouter.get("/",async(req,res)=>res.json(await prisma.group.findMany({where:{members:{some:{userId:req.auth!.userId}}},include:{members:{include:{user:{select:{id:true,name:true,email:true,upiId:true}}}},_count:{select:{expenses:true}}},orderBy:{createdAt:"desc"}})));
groupsRouter.post("/",async(req,res)=>{const d=z.object({name:z.string().min(2).max(100)}).parse(req.body);const g=await prisma.group.create({data:{name:d.name,ownerId:req.auth!.userId,members:{create:{userId:req.auth!.userId,role:"OWNER"}}},include:{members:true}});res.status(201).json(g);});
groupsRouter.post("/join",async(req,res)=>{const {inviteCode}=z.object({inviteCode:z.string().min(4)}).parse(req.body);const g=await prisma.group.findUnique({where:{inviteCode}});if(!g)return res.status(404).json({error:"Invite code not found"}); await prisma.groupMember.upsert({where:{groupId_userId:{groupId:g.id,userId:req.auth!.userId}},create:{groupId:g.id,userId:req.auth!.userId},update:{}});res.json(g);});
// Optional ?take=&skip= pages the included expenses (newest first); _count.expenses is always the full total.
const page=z.object({take:z.coerce.number().int().min(1).max(100).optional(),skip:z.coerce.number().int().min(0).optional()});
groupsRouter.get("/:id",async(req,res)=>{const q=page.parse(req.query);const g=await prisma.group.findUnique({where:{id:req.params.id},include:{_count:{select:{expenses:true}},members:{include:{user:{select:{id:true,name:true,email:true,upiId:true}}}},expenses:{include:{payer:{select:{id:true,name:true}},category:true,participants:{include:{user:{select:{id:true,name:true}}}}},orderBy:[{date:"desc"},{createdAt:"desc"}],...(q.take?{take:q.take,skip:q.skip??0}:{})}}});if(!g||!await member(g.id,req.auth!.userId))return res.status(404).json({error:"Group not found"});res.json(g);});
groupsRouter.delete("/:id/members/:userId",async(req,res)=>{const g=await prisma.group.findUnique({where:{id:req.params.id}});if(!g||g.ownerId!==req.auth!.userId)return res.status(403).json({error:"Only the group owner can remove members"});if(req.params.userId===g.ownerId)return res.status(400).json({error:"Transfer ownership before removing yourself"});await prisma.groupMember.delete({where:{groupId_userId:{groupId:g.id,userId:req.params.userId}}});res.status(204).end();});
const people={payer:{select:{id:true,name:true}},receiver:{select:{id:true,name:true}}};
// Balances apply CONFIRMED settlements only; PENDING ones are listed separately until the receiver confirms.
groupsRouter.get("/:id/settlements",async(req,res)=>{
  if(!await member(req.params.id,req.auth!.userId))return res.status(404).json({error:"Group not found"});
  const [expenses,settlements]=await Promise.all([
    prisma.expense.findMany({where:{groupId:req.params.id},include:{participants:true}}),
    prisma.settlement.findMany({where:{groupId:req.params.id,status:{in:["CONFIRMED","PENDING"]}},include:people,orderBy:{createdAt:"desc"}}),
  ]);
  const balances=groupBalances(expenses,settlements);
  res.json({balances,transfers:optimizeSettlements(balances),pending:settlements.filter(s=>s.status==="PENDING")});
});
groupsRouter.get("/:id/settlements/history",async(req,res)=>{
  if(!await member(req.params.id,req.auth!.userId))return res.status(404).json({error:"Group not found"});
  res.json(await prisma.settlement.findMany({where:{groupId:req.params.id},include:people,orderBy:{createdAt:"desc"}}));
});
const settlementInput=z.object({receiverId:z.string(),amount:z.coerce.number().positive(),method:z.enum(["UPI","CASH"]),reference:z.string().trim().max(64).optional()});
// The signed-in user records a payment they made to another member; it stays PENDING until the receiver confirms.
groupsRouter.post("/:id/settlements",async(req,res)=>{
  const d=settlementInput.parse(req.body),payerId=req.auth!.userId,amountCents=toCents(d.amount);
  if(amountCents<=0)return res.status(400).json({error:"Amount must be at least ₹0.01"});
  if(d.receiverId===payerId)return res.status(400).json({error:"You can't pay yourself"});
  const [group,payer,receiver]=await Promise.all([prisma.group.findUnique({where:{id:req.params.id}}),member(req.params.id,payerId),member(req.params.id,d.receiverId)]);
  if(!group||!payer)return res.status(404).json({error:"Group not found"});
  if(!receiver)return res.status(400).json({error:"The receiver must be a member of this group"});
  const s=await prisma.settlement.create({data:{groupId:group.id,payerId,receiverId:d.receiverId,amountCents,method:d.method,reference:d.method==="UPI"&&d.reference?d.reference:null},include:people});
  await notify(d.receiverId,`${s.payer.name} marked ${rupees(amountCents)} as paid to you in ${group.name} (${d.method==="UPI"?"UPI":"cash"}${s.reference?`, ref ${s.reference}`:""}). Confirm it on the group page.`);
  res.status(201).json(s);
});
