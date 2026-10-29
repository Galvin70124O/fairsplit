import { createRouter } from "../lib/router.js"; import { prisma } from "../lib/prisma.js"; import { requireAuth } from "../middleware/auth.js"; import { forecastMonth } from "../lib/forecast.js"; import { materialiseDue, templateShares } from "../lib/recurring.js";
export const dashboardRouter=createRouter();dashboardRouter.use(requireAuth);dashboardRouter.get("/",async(req,res)=>{await materialiseDue(prisma,{userId:req.auth!.userId});const userId=req.auth!.userId, start=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),1)); /* UTC, like budget months in budgets.ts */// One snapshot for the totals and the recent list, so an expense saved mid-request is in both or in neither.
const [shares,budgets,recent]=await prisma.$transaction([prisma.expenseParticipant.findMany({where:{userId,expense:{date:{gte:start}}},include:{expense:{include:{category:true,payer:true}}}}),prisma.budget.aggregate({where:{userId,month:start},_sum:{limitCents:true}}),prisma.expense.findMany({where:{OR:[{payerId:userId},{participants:{some:{userId}}}]},include:{receipt:{select:{size:true,createdAt:true}},category:true,payer:{select:{id:true,name:true}},group:{select:{id:true,ownerId:true}},participants:{where:{userId}}},take:6,orderBy:{date:"desc"}})],{isolationLevel:"RepeatableRead"});let mine=0,owed=0,owe=0;const cats:Record<string,number>={};for(const p of shares){mine+=p.shareCents;cats[p.expense.category.name]=(cats[p.expense.category.name]||0)+p.shareCents;if(p.expense.payerId===userId)owed+=p.expense.amountCents-p.shareCents;else owe+=p.shareCents;}res.json({totalSpendingCents:mine,myShareCents:mine,owedCents:owed,oweCents:owe,remainingBudgetCents:(budgets._sum.limitCents||0)-mine,categoryBreakdown:cats,recent});});

// My share per month for the last 6 months (UTC months, like budgets) plus a forecast for the current one.
dashboardRouter.get("/trend",async(req,res)=>{
  await materialiseDue(prisma,{userId:req.auth!.userId});
  const userId=req.auth!.userId,now=new Date(),y=now.getUTCFullYear(),m=now.getUTCMonth();
  const starts=Array.from({length:6},(_,i)=>new Date(Date.UTC(y,m-5+i,1)));
  const end=new Date(Date.UTC(y,m+1,1));
  const shares=await prisma.expenseParticipant.findMany({where:{userId,expense:{date:{gte:starts[0],lt:end}}},select:{shareCents:true,expense:{select:{date:true,description:true,recurringExpenseId:true}}}});
  const totals=starts.map(()=>0);
  for(const s of shares){const d=s.expense.date,i=(d.getUTCFullYear()-starts[0].getUTCFullYear())*12+d.getUTCMonth()-starts[0].getUTCMonth();if(i>=0&&i<6)totals[i]+=s.shareCents;}
  const daysInMonth=new Date(Date.UTC(y,m+1,0)).getUTCDate(),day=now.getUTCDate();
  // Recurring bills are recognised from the previous 3 months, so pass this month and those three.
  const tpl=await prisma.recurringExpense.findMany({where:{active:true,participantIds:{has:userId}}});
  const templates=tpl.map(t=>({id:t.id,description:t.description,nextRunAt:t.nextRunAt,myShareCents:templateShares(t)[t.participantIds.indexOf(userId)]??0}));
  const forecast=forecastMonth({today:now,templates,items:shares.map(s=>({description:s.expense.description,date:s.expense.date,shareCents:s.shareCents,recurringId:s.expense.recurringExpenseId}))});
  res.json({
    months:starts.map((d,i)=>({month:d.toISOString().slice(0,7),spentCents:totals[i]})),
    current:{month:starts[5].toISOString().slice(0,7),spentCents:totals[5],day,daysInMonth,...forecast},
  });
});
