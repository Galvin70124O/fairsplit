# UI Restyle Prompts for Claude Code (VS Code)

Inspiration sources: **Mobbin** (real-app screen patterns) + **21st.dev** (React/Tailwind/shadcn components).

---

## Step 0: One-time setup (do this first)

1. **Connect 21st.dev to Claude Code** so it can search and install 21st.dev components directly:
   - Sign in at https://21st.dev/mcp and click **API key** to create and copy a key.
   - Easiest: in the Claude Code chat, run:
     ```
     /plugin marketplace add 21st-dev/claude-code-plugin
     /plugin install 21st@21st
     ```
   - Or, in a terminal (put your key in place of YOUR_KEY):
     ```
     claude mcp add --transport http 21st https://21st.dev/api/mcp --header "x-api-key: YOUR_KEY"
     ```
   - Run `claude mcp list` (or type `/mcp` in Claude Code) and check that `21st` is connected.
   - Wherever a prompt below says "21st.dev Magic MCP", it means this `21st` connection.
2. **Mobbin needs a login, so Claude can't browse it.** For each project, open the Mobbin apps listed below, screenshot 2–3 screens you like, and **drag the screenshots into the Claude Code chat** along with the prompt. This step does the most to improve the result.
3. Commit before each prompt (`git commit -am "pre-restyle"`) so you can roll back.

> Note: 21st.dev components are React. For **Flask** and **Streamlit** projects, the prompts tell Claude to *recreate the look* (Tailwind / CSS), not install React.

---

## 1. CareerPilotAI (Flask + Jinja)

**Style: "Calm AI SaaS"**: light, airy, one indigo accent, soft gradient hero, card-based results.
**Mobbin references:** LinkedIn (job cards), Wellfound, Linear (clean typography), Notion (empty states).
**21st.dev pieces:** aurora/gradient hero background, file-upload dropzone, animated circular progress (resume score), bento grid, vertical timeline (career roadmap), badge/chip groups (skills).

```
Restyle the CareerPilotAI UI. Do NOT change any backend logic, routes, ML code, or form field names. Only templates/ and static/.

Style direction: "Calm AI SaaS" — inspired by LinkedIn job cards, Linear's typography, and 21st.dev components.
- Add Tailwind via CDN in templates (no build step; this deploys to Render as plain Flask).
- Font: Inter. Palette: white/slate-50 background, slate-900 text, single accent indigo-600, success emerald, warning amber.
- Hero: soft aurora gradient background (indigo → violet → sky, blurred blobs), headline + subtext, big drag-and-drop upload zone (dashed border, icon, "PDF, DOCX or TXT · max 2MB"), keep the existing <form> and input name.
- Results page as a bento grid: (1) predicted career card with confidence bar, (2) resume score as an animated SVG circular progress ring, (3) detected skills as pill chips (matched = indigo, missing = outline/amber), (4) skill-gap list, (5) career roadmap as a vertical timeline, (6) Remotive job listings as LinkedIn-style cards (company initial avatar, title, tags, "Apply" button).
- Use the 21st.dev Magic MCP to find reference components (aurora background, file upload, circular progress, timeline, bento grid), then port them to plain HTML + Tailwind + small vanilla JS. No React.
- Loading state: skeleton shimmer while the resume is processed. Mobile responsive. Accessible contrast, focus rings.
- Put shared layout in templates/base.html and extend it.
Use the attached Mobbin screenshots as visual reference. Show me a summary of changed files when done.
```

---

## 2. FairSplit (hostel expense manager)

**Style: "Friendly fintech"**: mobile-first, big balance card, green/red money semantics, rounded and playful.
**Mobbin references:** Splitwise (group/balance flows), Cash App (bold numbers, simple actions), Revolut (cards, activity feed), Google Pay India (UPI feel).
**21st.dev pieces:** animated number counter, avatar stack/group, segmented tabs, expandable cards, bottom sheet/drawer, toast, empty state.

```
Restyle FairSplit's frontend. First inspect the repo and tell me the frontend stack (plain HTML/JS or React). Do NOT change API calls, DB code, or the split/settlement algorithms.

Style direction: "Friendly fintech" — inspired by Splitwise, Cash App, Revolut and Google Pay, using 21st.dev components.
- Mobile-first (looks like an app on phones, centered max-w-md column on desktop). Bottom nav: Groups, Add (+ floating button), Activity, Insights.
- Font: Plus Jakarta Sans or Inter. Background: off-white (#F7F7F5); cards white, rounded-2xl, subtle shadow. Accent: teal/emerald. "You are owed" = green, "You owe" = rose, settled = slate.
- Group home: hero balance card with an animated count-up number, avatar stack of members, quick actions (Add expense, Settle up, Remind).
- Expense list: activity-feed rows with a category icon (Mess, Rent, WiFi, Travel, Snacks…), payer avatar, amount right-aligned, date grouping headers.
- Add expense: bottom-sheet/drawer, large amount input, segmented control for split mode (Equal / % / Shares / Exact), participant chips.
- Settle up: simplified-transfer cards "Rahul → Priya ₹340" with UPI ref input and status pill (pending/sent/confirmed/disputed).
- Insights: budget forecast progress bar, category donut, fairness score gauge.
- Toasts for actions, friendly empty states.
- If React: use the 21st.dev Magic MCP to pull components (number ticker, avatar group, tabs, drawer, toast) with Tailwind + shadcn. If plain HTML/JS: use Magic MCP for reference and port to Tailwind + vanilla JS.
Use the attached Mobbin screenshots as reference. Seed the UI with the demo group "Hostel Room 214" (Arjun, Priya, Rahul, Sneha) so I can screenshot it.
```

---

## 3. FinSight AI (personal-finance analytics)

**Style: "Premium dark dashboard"**: deep navy/black, glassy cards, neon-green accent, data-dense but clean.
**Mobbin references:** Copilot Money, Monzo (spending insights), Revolut (analytics), Robinhood (charts).
**21st.dev pieces:** bento grid, stat cards with sparklines, shadcn charts (area/bar/donut), spotlight/glow card, command palette, sidebar.

```
Restyle FinSight AI's UI. Inspect the stack first and adapt (React → use 21st.dev components via Magic MCP; Flask/HTML → port to Tailwind; Streamlit → custom theme + CSS). Don't change data/ML logic.

Style direction: "Premium dark dashboard" — inspired by Copilot Money, Monzo insights, and Robinhood charts.
- Background #0B0F17, cards #121826 with 1px white/5% border and soft glow on hover (21st.dev spotlight card). Text slate-100/slate-400. Accent lime/emerald (#A3E635) for positive, rose for overspend, violet for AI insights.
- Font: Geist or Inter; numbers in tabular-nums.
- Layout: collapsible left sidebar + top bar with month picker and search (command palette, Cmd/Ctrl+K).
- Overview bento grid: Net balance (big number + sparkline), Income vs Expense area chart, Category donut, Top merchants list, Budget progress bars, "AI Insight" card with a subtle gradient border and plain-language tips.
- Transactions table: sticky header, category icons, amount colors, filters as chips.
- Smooth but restrained motion (fade/slide-in, no bouncing).
Use the attached Mobbin screenshots as reference.
```

---

## 4. FORAGE / Pantry IQ (Streamlit)

**Style: "Fresh & organic"**: warm cream, leafy green, rounded cards, food-friendly and calm.
**Mobbin references:** Too Good To Go, Yuka (good/bad scoring badges), Mealime, Instacart.
**21st.dev pieces (as visual reference only):** stat/KPI cards, badges, alert banners, progress bars.

```
Restyle the FORAGE Streamlit dashboard. Do NOT change data loading, Neon/DB code, auth, or ML models. Only presentation.

Style direction: "Fresh & organic" — inspired by Too Good To Go, Yuka and Mealime; borrow card/badge styling from 21st.dev (recreate in CSS, Streamlit can't use React components).
- Create .streamlit/config.toml theme: primaryColor "#2F7D4F" (leaf green), backgroundColor "#FBF8F1" (cream), secondaryBackgroundColor "#F1ECE0", textColor "#1F2A22", font "sans serif".
- Add a ui/styles.py that injects CSS once via st.markdown(unsafe_allow_html=True): Google Font "DM Sans" (headings "Fraunces" optional), rounded-2xl cards with soft shadow, hide Streamlit default menu/footer, tighter top padding.
- Make reusable helpers in ui/components.py: kpi_card(label, value, delta, icon), badge(text, tone), expiry_alert(item, days_left) — tones: fresh green, use-soon amber, expired terracotta.
- Overview: row of KPI cards (Total purchased, Consumed, Wasted %, Money lost), waste trend chart, top-wasted foods list with Yuka-style colored score dots.
- Expiry page: cards grouped "Expired / Use within 2 days / This week".
- Predictions & recommendations: card per item with predicted demand and a "Buy less / Buy same / Buy more" badge.
- Charts: Plotly with a matching palette (greens, amber, terracotta), transparent background, no gridline clutter.
- Sidebar: logo/wordmark "FORAGE", clean nav with emoji or icons.
Use the attached Mobbin screenshots as reference. It must still work on Streamlit Cloud.
```

---

## 5. Weather Data Analyzer (rebuild + UI upgrade)

**Style: "Atmospheric glass"**: background changes with the weather/time of day, frosted glass cards, huge temperature.
**Mobbin references:** Apple Weather, CARROT Weather, Windy, Google Weather.
**21st.dev pieces:** glassmorphism card, animated gradient background, horizontal scroll carousel, animated icons.

```
Upgrade the weather-data-analyzer UI as part of the rebuild. Keep the OpenWeatherMap logic; if the rebuild changes stack, apply this style to the new stack.

Style direction: "Atmospheric glass" — inspired by Apple Weather and CARROT Weather, glass cards from 21st.dev.
- Dynamic background gradient by condition + time: clear day (sky blue → light), night (indigo → near-black), clouds (slate), rain (blue-grey, optional subtle rain animation), storm (deep purple).
- Frosted glass cards: rgba(255,255,255,0.12), backdrop-filter blur(16px), 1px white/20% border, rounded-3xl, white text.
- Hero: city name, giant thin temperature (e.g. 96px, font-weight 200), condition, H/L.
- Hourly forecast: horizontal scrolling strip. 7-day forecast: rows with min–max temperature range bars (Apple style).
- Detail tiles grid: feels like, humidity, wind (compass), UV, pressure, sunrise/sunset arc, AQI.
- Analytics section (the "analyzer" part): temperature/humidity trend charts styled to match (transparent bg, white lines, soft fill).
- City search with autocomplete feel, recent cities as chips.
- If Streamlit: implement with config.toml + injected CSS and st.markdown HTML cards. If React: use 21st.dev Magic MCP components.
Use the attached Mobbin screenshots as reference.
```

---

## 6. Bonus: Carbon Footprint Tracker & Irrigation prototype

- **Carbon Footprint Tracker:** "Eco gamified." Mobbin refs: Duolingo (streaks, progress), Joro/Klima (footprint breakdown), Apple Fitness rings. 21st.dev: progress rings, streak counter, animated number. Palette: forest green + sand, with a friendly mascot-free illustration style.
- **Smart Irrigation prototype:** "Technical control panel." Mobbin refs: Home Assistant, Tesla app, Linear. 21st.dev: toggle switches, status LEDs, code/terminal block for the Boolean expressions. Dark slate, cyan for active valves, mono font (JetBrains Mono) for logic and truth tables.

---

## Tip: lock the style in CLAUDE.md

After a restyle looks right, ask Claude Code:
```
Add a "## Design system" section to CLAUDE.md describing the colors, fonts, spacing, radius, and component patterns we just used, so future features follow the same style.
```
