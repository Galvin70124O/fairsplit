import { createRouter } from "../lib/router.js"; import { z } from "zod"; import { prisma } from "../lib/prisma.js"; import { requireAuth } from "../middleware/auth.js"; import { groupBalances, optimizeSettlements, toCents } from "../lib/money.js"; import { notify, rupees } from "../lib/notify.js"; import { newInviteCode } from "../lib/inviteCode.js"; import { HttpError } from "../middleware/errors.js"; import { materialiseDue } from "../lib/recurring.js";
export const groupsRouter=createRouter(); groupsRouter.use(requireAuth);
async function member(groupId:string,userId:string){return prisma.groupMember.findUnique({where:{groupId_userId:{groupId,userId}}});}
groupsRouter.get("/",async(req,res)=>res.json(await prisma.group.findMany({where:{members:{some:{userId:req.auth!.userId}}},include:{members:{include:{user:{select:{id:true,name:true,email:true,upiId:true}}}},_count:{select:{expenses:true}}},orderBy:{createdAt:"desc"}})));
/** Creates with a fresh random invite code, retrying in the (very unlikely) case of a collision. */
async function withInviteCode<T>(write:(code:string)=>Promise<T>):Promise<T>{for(let i=0;;i++){try{return await write(newInviteCode());}catch(e:any){if(e?.code!=="P2002"||i>=4)throw e;}}}
groupsRouter.post("/",async(req,res)=>{const d=z.object({name:z.string().trim().min(2).max(100)}).parse(req.body);const g=await withInviteCode(inviteCode=>prisma.group.create({data:{name:d.name,inviteCode,ownerId:req.auth!.userId,members:{create:{userId:req.auth!.userId,role:"OWNER"}}},include:{members:true}}));res.status(201).json(g);});
// Demo workspaces are sealed: demo users can't join other groups, and demo groups behave as if their codes don't exist.
async function invited(inviteCode:string,userId:string){const me=await prisma.user.findUnique({where:{id:userId},select:{isDemo:true}});if(me?.isDemo)throw new HttpError(403,"Demo workspaces can't join other groups");const g=await prisma.group.findUnique({where:{inviteCode},include:{owner:{select:{name:true,isDemo:true}},_count:{select:{members:true}}}});if(!g||g.owner.isDemo)throw new HttpError(404,"Invite code not found");return g;}
groupsRouter.post("/join",async(req,res)=>{const {inviteCode}=z.object({inviteCode:z.string().min(4)}).parse(req.body);const {owner:_o,_count:_c,...g}=await invited(inviteCode,req.auth!.userId); await prisma.groupMember.upsert({where:{groupId_userId:{groupId:g.id,userId:req.auth!.userId}},create:{groupId:g.id,userId:req.auth!.userId},update:{}});res.json(g);});
// The /join/<code> page: which group a link opens, before joining (read-only, same rules as joining).
groupsRouter.get("/invite/:code",async(req,res)=>{const g=await invited(req.params.code,req.auth!.userId);res.json({id:g.id,name:g.name,ownerName:g.owner.name,memberCount:g._count.members,member:!!await member(g.id,req.auth!.userId)});});
// Optional ?take=&skip= pages the included expenses (newest first); _count.expenses is always the full total.
const page=z.object({take:z.coerce.number().int().min(1).max(100).optional(),skip:z.coerce.number().int().min(0).optional()});
groupsRouter.get("/:id",async(req,res)=>{const q=page.parse(req.query);if(await member(req.params.id,req.auth!.userId))await materialiseDue(prisma,{groupId:req.params.id});const g=await prisma.group.findUnique({where:{id:req.params.id},include:{_count:{select:{expenses:true}},members:{include:{user:{select:{id:true,name:true,email:true,upiId:true}}}},expenses:{include:{receipt:{select:{size:true,createdAt:true}},payer:{select:{id:true,name:true}},category:true,participants:{include:{user:{select:{id:true,name:true}}}}},orderBy:[{date:"desc"},{createdAt:"desc"}],...(q.take?{take:q.take,skip:q.skip??0}:{})}}});if(!g||!await member(g.id,req.auth!.userId))return res.status(404).json({error:"Group not found"});res.json(g);});
/** Throws unless userId's balance in the group is exactly zero and no payment involving them is pending. */
async function assertSettled(groupId:string,userId:string,who:"you"|string){
  const [expenses,settlements]=await Promise.all([prisma.expense.findMany({where:{groupId},include:{participants:true}}),prisma.settlement.findMany({where:{groupId,status:{in:["CONFIRMED","PENDING"]}}})]);
  // A pending payment is the more actionable reason, so report it before the balance.
  const pending=settlements.find(s=>s.status==="PENDING"&&(s.payerId===userId||s.receiverId===userId));
  if(pending)throw new HttpError(409,`There's a pending ${rupees(pending.amountCents)} payment involving ${who==="you"?"you":who}. It needs to be confirmed, rejected or cancelled first.`);
  const bal=groupBalances(expenses,settlements)[userId]??0;
  const subject=who==="you"?"You":who;
  if(bal<0)throw new HttpError(409,`${subject} ${who==="you"?"owe":"owes"} ${rupees(-bal)} in this group. Settle ${rupees(-bal)} first.`);
  if(bal>0)throw new HttpError(409,`${subject} ${who==="you"?"are":"is"} owed ${rupees(bal)} in this group. Settle ${rupees(bal)} first.`);
}
async function ownedGroup(id:string,userId:string){const g=await prisma.group.findUnique({where:{id}});if(!g||!await member(id,userId))throw new HttpError(404,"Group not found");if(g.ownerId!==userId)throw new HttpError(403,"Only the group owner can do that");return g;}
groupsRouter.delete("/:id/members/:userId",async(req,res)=>{const g=await ownedGroup(req.params.id,req.auth!.userId);if(req.params.userId===g.ownerId)return res.status(400).json({error:"The owner can't be removed. Delete the group instead."});const m=await prisma.groupMember.findUnique({where:{groupId_userId:{groupId:g.id,userId:req.params.userId}}},);if(!m)return res.status(404).json({error:"That person isn't in this group"});const u=await prisma.user.findUnique({where:{id:req.params.userId},select:{name:true}});await assertSettled(g.id,req.params.userId,u?.name??"They");await prisma.groupMember.delete({where:{groupId_userId:{groupId:g.id,userId:req.params.userId}}});await notify(req.params.userId,`You were removed from ${g.name}.`);res.status(204).end();});
groupsRouter.post("/:id/leave",async(req,res)=>{const userId=req.auth!.userId;const g=await prisma.group.findUnique({where:{id:req.params.id}});if(!g||!await member(g.id,userId))return res.status(404).json({error:"Group not found"});if(g.ownerId===userId)return res.status(400).json({error:"The owner can't leave. Transfer ownership to another member first, or delete the group."});await assertSettled(g.id,userId,"you");await prisma.groupMember.delete({where:{groupId_userId:{groupId:g.id,userId}}});res.status(204).end();});
// Owner-only: hand the group to another current member (confirmed with the exact group name). Every owner check reads
// Group.ownerId, so rename, invite code, delete, removing members and editing others' expenses follow at once. The old
// owner stays as a normal member. updateMany on ownerId makes two racing transfers apply only once.
groupsRouter.post("/:id/owner",async(req,res)=>{
  const g=await ownedGroup(req.params.id,req.auth!.userId),me=req.auth!.userId;
  const d=z.object({userId:z.string(),confirmName:z.string()}).parse(req.body);
  if(d.confirmName.trim()!==g.name)return res.status(400).json({error:"Type the group name exactly to confirm"});
  if(d.userId===me)return res.status(400).json({error:"You already own this group"});
  if(!await member(g.id,d.userId))return res.status(400).json({error:"The new owner must be a current member of this group"});
  const moved=await prisma.$transaction(async tx=>{
    const r=await tx.group.updateMany({where:{id:g.id,ownerId:me},data:{ownerId:d.userId}});
    if(!r.count)return false;
    await tx.groupMember.update({where:{groupId_userId:{groupId:g.id,userId:me}},data:{role:"MEMBER"}});
    await tx.groupMember.update({where:{groupId_userId:{groupId:g.id,userId:d.userId}},data:{role:"OWNER"}});
    return true;
  });
  if(!moved)return res.status(409).json({error:"Ownership of this group has already changed"});
  const from=await prisma.user.findUnique({where:{id:me},select:{name:true}});
  await notify(d.userId,`${from?.name??"The owner"} made you the owner of ${g.name}. You can now rename it, manage the invite code and members, and edit anyone's expenses there.`);
  res.json({id:g.id,ownerId:d.userId});
});
groupsRouter.patch("/:id",async(req,res)=>{const g=await ownedGroup(req.params.id,req.auth!.userId);const d=z.object({name:z.string().trim().min(2).max(100)}).parse(req.body);res.json(await prisma.group.update({where:{id:g.id},data:{name:d.name}}));});
groupsRouter.post("/:id/invite-code",async(req,res)=>{const g=await ownedGroup(req.params.id,req.auth!.userId);res.json(await withInviteCode(inviteCode=>prisma.group.update({where:{id:g.id},data:{inviteCode},select:{id:true,inviteCode:true}})));});
// Deleting removes the group's expenses too; Expense.group is SetNull, so otherwise they'd turn into "personal" expenses.
groupsRouter.delete("/:id",async(req,res)=>{const g=await ownedGroup(req.params.id,req.auth!.userId);const d=z.object({confirmName:z.string()}).parse(req.body??{});if(d.confirmName.trim()!==g.name)return res.status(400).json({error:"Type the group name exactly to confirm"});await prisma.$transaction([prisma.expense.deleteMany({where:{groupId:g.id}}),prisma.recurringExpense.deleteMany({where:{groupId:g.id}}),prisma.group.delete({where:{id:g.id}})]);res.status(204).end();});
const people={payer:{select:{id:true,name:true}},receiver:{select:{id:true,name:true}}};
// Balances apply CONFIRMED settlements only; PENDING ones are listed separately until the receiver confirms.
async function settleUp(groupId:string){
  const [expenses,settlements]=await Promise.all([
    prisma.expense.findMany({where:{groupId},include:{participants:true}}),
    prisma.settlement.findMany({where:{groupId,status:{in:["CONFIRMED","PENDING"]}},include:people,orderBy:{createdAt:"desc"}}),
  ]);
  const balances=groupBalances(expenses,settlements);
  return {balances,transfers:optimizeSettlements(balances),pending:settlements.filter(s=>s.status==="PENDING")};
}
// "Remind" on Settle up: one in-app SETTLEMENT_REMINDER per sender, debtor and group per 24 hours. There's no column
// for the sender (no schema change), so the message starts with a fixed prefix that identifies sender and group.
const REMIND_EVERY=24*60*60*1000;
const reminderPrefix=(from:string,group:string)=>`Reminder from ${from} in ${group}:`;
const recentReminders=(userIds:string[],prefix:string)=>prisma.notification.findMany({where:{userId:{in:userIds},type:"SETTLEMENT_REMINDER",message:{startsWith:prefix},createdAt:{gte:new Date(Date.now()-REMIND_EVERY)}},orderBy:{createdAt:"asc"},select:{userId:true,createdAt:true}});
// `reminders`: when I last reminded each person who owes me (within 24 hours), so the page can say "Reminder sent".
groupsRouter.get("/:id/settlements",async(req,res)=>{
  const meId=req.auth!.userId;
  if(!await member(req.params.id,meId))return res.status(404).json({error:"Group not found"});
  const [s,group,me]=await Promise.all([settleUp(req.params.id),prisma.group.findUnique({where:{id:req.params.id},select:{name:true}}),prisma.user.findUnique({where:{id:meId},select:{name:true}})]);
  const owing=s.transfers.filter(t=>t.to===meId).map(t=>t.from);
  const sent=owing.length&&group&&me?await recentReminders(owing,reminderPrefix(me.name,group.name)):[];
  res.json({...s,reminders:Object.fromEntries(sent.map(n=>[n.userId,n.createdAt]))});
});
groupsRouter.post("/:id/reminders",async(req,res)=>{
  const {userId}=z.object({userId:z.string()}).parse(req.body),meId=req.auth!.userId;
  const [group,me]=await Promise.all([prisma.group.findUnique({where:{id:req.params.id}}),prisma.user.findUnique({where:{id:meId},select:{name:true}})]);
  if(!group||!me||!await member(group.id,meId))return res.status(404).json({error:"Group not found"});
  const t=(await settleUp(group.id)).transfers.find(t=>t.from===userId&&t.to===meId);
  if(!t)return res.status(400).json({error:"They don't owe you anything in this group"});
  const prefix=reminderPrefix(me.name,group.name);
  // The advisory lock makes two quick presses (or two tabs) create one reminder, not two.
  const result=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`remind:${group.id}:${meId}:${userId}`}::text))`;
    const last=await tx.notification.findFirst({where:{userId,type:"SETTLEMENT_REMINDER",message:{startsWith:prefix},createdAt:{gte:new Date(Date.now()-REMIND_EVERY)}},orderBy:{createdAt:"desc"}});
    if(last)return {sent:false,sentAt:last.createdAt};
    const n=await tx.notification.create({data:{userId,type:"SETTLEMENT_REMINDER",message:`${prefix} you owe them ${rupees(t.amountCents)}. Settle up on the group page.`}});
    return {sent:true,sentAt:n.createdAt};
  });
  res.status(result.sent?201:200).json(result);
});
groupsRouter.get("/:id/settlements/history",async(req,res)=>{
  if(!await member(req.params.id,req.auth!.userId))return res.status(404).json({error:"Group not found"});
  res.json(await prisma.settlement.findMany({where:{groupId:req.params.id},include:people,orderBy:{createdAt:"desc"}}));
});
// Read-only: per member, what they paid and what their split came to over the last N UTC calendar months
// (the current month plus the N-1 before it), across ALL of the group's expenses. Used by the split ring and fairness meter.
groupsRouter.get("/:id/shares",async(req,res)=>{
  const {months}=z.object({months:z.coerce.number().int().min(1).max(12).default(3)}).parse(req.query);
  if(!await member(req.params.id,req.auth!.userId))return res.status(403).json({error:"You're not a member of this group"});
  const now=new Date(),from=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-(months-1),1));
  const inWindow={groupId:req.params.id,date:{gte:from}};
  const [members,paid,shares,total]=await Promise.all([
    prisma.groupMember.findMany({where:{groupId:req.params.id},include:{user:{select:{id:true,name:true}}}}),
    prisma.expense.groupBy({by:["payerId"],where:inWindow,_sum:{amountCents:true}}),
    prisma.expenseParticipant.groupBy({by:["userId"],where:{expense:inWindow},_sum:{shareCents:true}}),
    prisma.expense.aggregate({where:inWindow,_sum:{amountCents:true},_count:true}),
  ]);
  const paidBy=new Map(paid.map(p=>[p.payerId,p._sum.amountCents??0])),shareOf=new Map(shares.map(s=>[s.userId,s._sum.shareCents??0]));
  // People who have left still paid for, or shared, expenses in the window; they're totalled together so members + formerMembers = totalCents.
  const current=new Set(members.map(m=>m.userId)),former=(rows:[string,number][])=>rows.reduce((a,[id,v])=>a+(current.has(id)?0:v),0);
  res.json({months,from:from.toISOString(),expenseCount:total._count,totalCents:total._sum.amountCents??0,
    members:members.map(m=>({userId:m.userId,name:m.user.name,paidCents:paidBy.get(m.userId)??0,shareCents:shareOf.get(m.userId)??0})),
    formerMembers:{paidCents:former([...paidBy]),shareCents:former([...shareOf])}});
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
