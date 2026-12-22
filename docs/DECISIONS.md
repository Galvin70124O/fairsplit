# Decisions

Choices already made, newest last.

- **2026-12-22, suggested payments:** exact minimum by bitmask DP for up to 15 people with open balances, largest-first above that. Why 15: time doubles per person (about 2 ms at 15 and 60 ms at 20 on a laptop), it runs on every Settle up load and blocks the server, and the free Render instance is much slower. The API returns `exact`, so the page never claims "fewest" for a fallback.
