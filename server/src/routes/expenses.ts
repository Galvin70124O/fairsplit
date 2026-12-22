import { createRouter } from "../lib/router.js"; import { z } from "zod"; import { prisma } from "../lib/prisma.js"; import { requireAuth } from "../middleware/auth.js"; import { calculateSplit, toCents } from "../lib/money.js"; import { HttpError } from "../middleware/errors.js"; import { nextOccurrence, periodOf, templateShares } from "../lib/recurring.js"; import express from "express"; import { RECEIPT_MAX_BYTES, sniffImage } from "../lib/receipts.js";
export const expensesRouter=createRouter(); expensesRouter.use(requireAuth);
const input=z.object({description:z.string().min(1).max(160),amount:z.coerce.number().positive(),date:z.coerce.date(),categoryId:z.string(),groupId:z.string().nullable().optional(),payerId:z.string(),notes:z.string().max(1000).optional(),splitMethod:z.enum(["EQUAL","EXACT","PERCENTAGE","SHARES","CUSTOM"]),participants:z.array(z.object({userId:z.string(),value:z.coerce.number().nonnegative().optional()})).min(1)});

/**
 * Shared by create (POST) and edit (PUT): validates the body, checks category, group membership and the
 * private-expense rule, and computes each participant's share. `value` keeps what was typed so the form
 * can be prefilled on edit: EXACT/CUSTOM in paise, PERCENTAGE/SHARES in hundredths (the column is an Int,
 * so 33.33 would otherwise be truncated to 33), EQUAL as 1.
 */
async function parseExpense(body:unknown,userId:string){
  const d=input.parse(body),amountCents=toCents(d.amount);
  if(amountCents<=0)throw new HttpError(400,"Amount must be at least ₹0.01");
  const category=await prisma.category.findUnique({where:{id:d.categoryId}});
  if(!category)throw new HttpError(400,"Choose a valid category");
  const ids=[d.payerId,...d.participants.map(p=>p.userId)];
  if(d.groupId){
    if(!await prisma.groupMember.findUnique({where:{groupId_userId:{groupId:d.groupId,userId}}}))throw new HttpError(403,"Not a group member");
    const count=await prisma.groupMember.count({where:{groupId:d.groupId,userId:{in:ids}}});
    if(count!==new Set(ids).size)throw new HttpError(400,"Every payer and participant must belong to the group");
  } else if(d.payerId!==userId||d.participants.some(p=>p.userId!==userId))throw new HttpError(403,"Private expenses may only belong to you");
  const exact=d.splitMethod==="EXACT"||d.splitMethod==="CUSTOM";
  const values=d.participants.map(p=>exact?toCents(p.value||0):p.value??(d.splitMethod==="EQUAL"?1:0));
  const shares=calculateSplit(amountCents,d.splitMethod,values);
  const stored=values.map(v=>d.splitMethod==="PERCENTAGE"||d.splitMethod==="SHARES"?Math.round(v*100):v);
  const data={description:d.description,amountCents,date:d.date,categoryId:d.categoryId,groupId:d.groupId||null,payerId:d.payerId,notes:d.notes,splitMethod:d.splitMethod};
  return {d,category,data,participants:d.participants.map((p,i)=>({userId:p.userId,shareCents:shares[i],value:stored[i]}))};
}

/** Only the payer, or the owner of the expense's group, may edit or delete it. */
async function editable(id:string,userId:string){
  const e=await prisma.expense.findUnique({where:{id},include:{group:{select:{ownerId:true}}}});
  if(!e)throw new HttpError(404,"Expense not found");
  if(e.payerId!==userId&&e.group?.ownerId!==userId)throw new HttpError(403,"Only the payer or the group owner can change this expense");
  return e;
}

async function budgetWarning(userId:string,categoryId:string,categoryName:string,date:Date){const month=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1));const budget=await prisma.budget.findUnique({where:{userId_categoryId_month:{userId,categoryId,month}}});if(!budget)return;const spent=await prisma.expenseParticipant.aggregate({where:{userId,expense:{categoryId,date:{gte:month,lt:new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,1))}}},_sum:{shareCents:true}});const total=spent._sum.shareCents||0;if(total>=budget.limitCents*.8)await prisma.notification.create({data:{userId,type:"BUDGET_WARNING",message:`You've reached ${Math.round(total/budget.limitCents*100)}% of your ${categoryName} budget.`}});}

const detail={receipt:{select:{size:true,createdAt:true}},participants:{include:{user:{select:{id:true,name:true}}}},payer:{select:{id:true,name:true}},category:true,group:{select:{id:true,name:true,ownerId:true}}};

// With ?take= (and optional skip) the response is a page: { items, total, myShareCents } over all matches; without it, the full array as before.
expensesRouter.get("/",async(req,res)=>{const q=z.object({search:z.string().optional(),groupId:z.string().optional(),categoryId:z.string().optional(),from:z.string().optional(),to:z.string().optional(),take:z.coerce.number().int().min(1).max(100).optional(),skip:z.coerce.number().int().min(0).optional()}).parse(req.query); const where:any={OR:[{payerId:req.auth!.userId},{participants:{some:{userId:req.auth!.userId}}}],...(q.groupId&&{groupId:q.groupId}),...(q.categoryId&&{categoryId:q.categoryId}),...(q.search&&{description:{contains:q.search,mode:"insensitive"}}),...(q.from||q.to?{date:{...(q.from&&{gte:new Date(q.from)}),...(q.to&&{lte:new Date(q.to)})}}:{})}; const include={payer:{select:{id:true,name:true}},category:true,group:{select:{id:true,name:true,ownerId:true}},participants:true};const orderBy=[{date:"desc" as const},{createdAt:"desc" as const}];if(!q.take)return res.json(await prisma.expense.findMany({where,include,orderBy}));const [items,total,mine]=await Promise.all([prisma.expense.findMany({where,include,orderBy,take:q.take,skip:q.skip??0}),prisma.expense.count({where}),prisma.expenseParticipant.aggregate({where:{userId:req.auth!.userId,expense:where},_sum:{shareCents:true}})]);res.json({items,total,myShareCents:mine._sum.shareCents??0});});
// A template is re-run every month from its date and from its stored (rounded) values, so both must work there.
function checkRepeat(date:Date,data:{amountCents:number;splitMethod:"EQUAL"|"EXACT"|"PERCENTAGE"|"SHARES"|"CUSTOM"},participants:{userId:string;value:number}[]){
  const oldest=new Date();oldest.setUTCFullYear(oldest.getUTCFullYear()-1);
  if(date<oldest)throw new HttpError(400,"A monthly bill can start at most a year ago");
  templateShares({amountCents:data.amountCents,splitMethod:data.splitMethod,participantIds:participants.map(p=>p.userId),participantValues:participants.map(p=>p.value)});
}
// Optional body.repeatMonthly = { dayOfMonth: 1-28 }: also saves a RecurringExpense template; this expense is its first bill.
const repeat=z.object({repeatMonthly:z.object({dayOfMonth:z.number().int().min(1).max(28)}).nullish()});
expensesRouter.post("/",async(req,res)=>{const userId=req.auth!.userId;const {d,category,data,participants}=await parseExpense(req.body,userId);const {repeatMonthly}=repeat.parse(req.body);if(repeatMonthly)checkRepeat(d.date,data,participants);const expense=repeatMonthly?await prisma.$transaction(async tx=>{const firstOfMonth=new Date(Date.UTC(d.date.getUTCFullYear(),d.date.getUTCMonth(),1));const t=await tx.recurringExpense.create({data:{description:data.description,amountCents:data.amountCents,frequency:"MONTHLY",startDate:d.date,nextRunAt:nextOccurrence(firstOfMonth,repeatMonthly.dayOfMonth),dayOfMonth:repeatMonthly.dayOfMonth,splitMethod:data.splitMethod,groupId:data.groupId,categoryId:data.categoryId,payerId:data.payerId,participantIds:participants.map(p=>p.userId),participantValues:participants.map(p=>p.value)}});return tx.expense.create({data:{...data,recurringExpenseId:t.id,recurringPeriod:periodOf(d.date),participants:{create:participants}},include:detail});}):await prisma.expense.create({data:{...data,participants:{create:participants}},include:detail});await budgetWarning(userId,d.categoryId,category.name,d.date);res.status(201).json(expense);});
expensesRouter.put("/:id",async(req,res)=>{const userId=req.auth!.userId;await editable(req.params.id,userId);const {data,participants}=await parseExpense(req.body,userId);res.json(await prisma.expense.update({where:{id:req.params.id},data:{...data,participants:{deleteMany:{},create:participants}},include:detail}));});
expensesRouter.delete("/:id",async(req,res)=>{await editable(req.params.id,req.auth!.userId);await prisma.expense.delete({where:{id:req.params.id}});res.status(204).end();});
// Receipt photo, one per expense, stored in Postgres. Upload, replace or remove: the payer or the group owner (as for
// editing). View: people in the split, the payer and the group owner. The type comes from the bytes (sniffImage).
const rawImage=express.raw({type:()=>true,limit:RECEIPT_MAX_BYTES});
async function viewable(id:string,userId:string){
  const e=await prisma.expense.findUnique({where:{id},select:{payerId:true,group:{select:{ownerId:true}},participants:{select:{userId:true}}}});
  if(!e||(e.payerId!==userId&&e.group?.ownerId!==userId&&!e.participants.some(p=>p.userId===userId)))throw new HttpError(404,"Expense not found");
}
expensesRouter.put("/:id/receipt",rawImage,async(req,res)=>{
  const e=await editable(req.params.id,req.auth!.userId);
  // Anyone can open a demo, so demos can't put files into the database.
  if((await prisma.user.findUnique({where:{id:req.auth!.userId},select:{isDemo:true}}))?.isDemo)throw new HttpError(403,"Photo uploads are turned off in demo workspaces");
  const data:Buffer=Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0);
  if(!data.length)return res.status(400).json({error:"Choose a photo to upload"});
  const mimeType=sniffImage(data);
  if(!mimeType)return res.status(415).json({error:"That file isn't a JPEG, PNG or WebP photo"});
  const bytes=new Uint8Array(data); // Prisma Bytes wants a plain Uint8Array
  const r=await prisma.receipt.upsert({where:{expenseId:e.id},create:{expenseId:e.id,mimeType,size:data.length,data:bytes},update:{mimeType,size:data.length,data:bytes,createdAt:new Date()},select:{size:true,createdAt:true,mimeType:true}});
  res.status(201).json(r);
});
expensesRouter.get("/:id/receipt",async(req,res)=>{
  await viewable(req.params.id,req.auth!.userId);
  const r=await prisma.receipt.findUnique({where:{expenseId:req.params.id}});
  if(!r)return res.status(404).json({error:"No receipt for this expense"});
  res.set({"Content-Type":r.mimeType,"Content-Length":String(r.size),"Content-Disposition":"inline; filename=\"receipt\""}).send(Buffer.from(r.data));
});
expensesRouter.delete("/:id/receipt",async(req,res)=>{await editable(req.params.id,req.auth!.userId);await prisma.receipt.deleteMany({where:{expenseId:req.params.id}});res.status(204).end();});
expensesRouter.get("/:id",async(req,res)=>{const e=await prisma.expense.findUnique({where:{id:req.params.id},include:detail});const uid=req.auth!.userId;if(!e||(!e.participants.some((p:any)=>p.userId===uid)&&e.payerId!==uid&&e.group?.ownerId!==uid))return res.status(404).json({error:"Expense not found"});res.json(e);});
