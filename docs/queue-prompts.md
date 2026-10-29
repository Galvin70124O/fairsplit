# FairSplit: unattended queue (paste one after another in the same Claude Code chat)

Each prompt works on its own branch from the latest main, commits and pushes often, and never merges.
If the laptop shuts down mid-task, the last pushed commit is safe; the report file says where it stopped.

## Q1. Ownership transfer
```
Unattended run: don't ask me questions; make sensible choices and note them in docs/overnight-report.md (create it, add a section per task: what was done, decisions, what's left, test results). Keep that report file UNTRACKED (never git add it) so it survives switching branches; it gets committed in the wrap-up. Commit and push after every working step so nothing is lost if the laptop shuts down.
Start from the latest main: git checkout main && git pull, then create branch "ownership". Do prompt 2 from docs/improvement-prompts.md (group ownership transfer). Never touch Neon: use a throwaway local Postgres for API tests. Run all tests and the build, push the branch, do NOT merge.
```

## Q2. Receipt photos
```
Same unattended rules as before (no questions, decisions in docs/overnight-report.md, commit and push after every working step, never touch Neon, never merge).
git checkout main && git pull, then create branch "receipts" from main (not from ownership). Do prompt 3 from docs/improvement-prompts.md (receipt photos; the Receipt table migration is approved). Run all tests and the build, push the branch.
```

## Q3. AI insights (no paid key needed)
```
Same unattended rules (no questions, decisions in docs/overnight-report.md, commit and push often, never touch Neon, never merge).
git checkout main && git pull, then create branch "insights" from main. Do prompt 4 from docs/improvement-prompts.md, with one change: don't wait for me to choose a provider. Build the pluggable provider layer and the rule-based fallback so the feature works fully with NO API key, implement one provider behind AI_PROVIDER/AI_API_KEY/AI_MODEL but leave it switched off, and list free-tier options with their limits and costs in the report for me to choose later. Run all tests and the build, push the branch.
```

## Q4. Wrap-up
```
Same unattended rules. Switch back to main. Finish docs/overnight-report.md with a short summary at the top: each branch, whether it's ready to merge, test results, anything risky, and the exact message I should send you to merge each one. Stop any local servers and the throwaway Postgres. Then git add only docs/overnight-report.md, commit it on main and push (docs only).
```
