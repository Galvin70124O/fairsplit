import "dotenv/config";import express from "express";import cors from "cors";import path from "node:path";import { fileURLToPath } from "node:url";import fs from "node:fs";import { authRouter } from "./routes/auth.js";import { groupsRouter } from "./routes/groups.js";import { expensesRouter } from "./routes/expenses.js";import { budgetsRouter } from "./routes/budgets.js";import { dashboardRouter } from "./routes/dashboard.js";import { metaRouter } from "./routes/meta.js";import { settlementsRouter } from "./routes/settlements.js";import { recurringRouter } from "./routes/recurring.js";import { errors } from "./middleware/errors.js";import helmet from "helmet";import { authLimiter } from "./middleware/security.js";
/** The Express app without listening, so API tests can drive it with supertest. */
export const app=express();
// One proxy hop (Render) so rate limits see the real client IP; secure headers; small JSON bodies only.
app.set("trust proxy",1);app.disable("x-powered-by");app.use(helmet());app.use(cors({origin:process.env.CLIENT_URL||"http://localhost:5173"}));app.use(express.json({limit:"100kb"}));
app.use(["/api/auth/login","/api/auth/register"],authLimiter);
app.get("/health",(_q,r)=>r.json({ok:true}));app.use("/api/auth",authRouter);app.use("/api/groups",groupsRouter);app.use("/api/expenses",expensesRouter);app.use("/api/budgets",budgetsRouter);app.use("/api/dashboard",dashboardRouter);app.use("/api/settlements",settlementsRouter);app.use("/api/recurring",recurringRouter);app.use("/api",metaRouter);app.use(errors);
// In production (e.g. Render) the same server also serves the built React app from client/dist.
const clientDist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../client/dist");
if(fs.existsSync(clientDist)){app.use(express.static(clientDist));app.get(/^\/(?!api\/|health$).*/,(_q,r)=>r.sendFile(path.join(clientDist,"index.html")));}
