# Branch `bridge-real-data`: what changed

A working branch. It does **not** replace `main` or the live Vercel site; nothing merges without the team's review.

**In one line:** the same product, now running on real data (NYC venture-backed startups, about 140 CBS people, 1,000+ live roles from the companies' own job boards) on Cloudflare, organized around relationships rather than job listings.

## Added

| Area | What |
| --- | --- |
| Real data | The seed's NYC venture-backed companies: AlleyWatch's largest NYC funding rounds (Nov 2025 to Nov 2026) plus NYC unicorns, minus PE-owned, public and acquired companies, plus ElevenLabs (London and New York co-headquarters), added by hand with sourced figures. Students see those that raised at least $50M (all 134 today); the CMC can change that bar. Every funding figure has a source link. Team-size bands in LinkedIn's ranges, each with a source. |
| Live roles | Refreshed from each company's own job board (Greenhouse, Ashby, Lever), NYC and remote US only (a remote posting titled for another market, like "Account Executive - UAE", is left out), on a schedule the CMC sets (monthly by default; daily to monthly), plus a "Refresh now" button. Titles read into 8 business functions. Pay and visa only when the posting states them. |
| Sign-in | Cloudflare Access with a one-time code to a Columbia email. No passwords stored. |
| Set-up | Several target functions (each defined), job types, sectors, clubs, visa need. A resume upload fills past employers and is kept privately so it can be reused on interest lists; the student can remove it anytime. |
| Network map (the landing page) | You at the center, CBS people on rings by tie strength, companies outside, bubble size = number of CBS people and speakers there. Two views: companies hiring in your functions, and your own pipeline. Shows the 16 companies with your strongest ties and says how many match in total. |
| Company page | Facts as tags (sector, HQ, stage, team size, CBS people, LinkedIn), sourced funding, momentum facts (no score), roles filterable by function and job type, "what the CBS people here have in common", CBS history for companies that came to campus. |
| Outreach | Opening a person shows the company's open roles. "Ask about this role" picks the exact posting for the draft. LinkedIn notes stay under 300 characters and name the real connection. Mark as sent sets a follow-up 5 business days out. |
| My pipeline | A smart table: one row per saved company, the people you contacted nested under it with a stage (Reached out, Has responded, Chat scheduled), follow-up date and notes, all editable in place. "Roles & status" tracks the open roles you care about as Interested, Applied, Interviewing or Offer. Drag rows (or use the arrow keys) to set your own priority order. |
| Speakers | CBS event speakers and club guests count as ties once reviewed, including upcoming talks ("Speaking at CBS AlleyCon 2027"). |
| CMC view (top right) | Demand vs supply by company, "Companies to approach" with a drafted invitation, messages this week, no outreach in 90 days, applications per company (counts only), the "busy" threshold, the inclusion bar, the refresh schedule, **Add a company**, and download/upload of every data table (alumni, speakers, CBS events). |
| Product team console | Companies: edit basics, take a company off the student pages and put it back (nothing deleted), add one. Speakers: approve from the campus-events queue (adding the company if it's new), edit, take down and restore, for both queue and curated speakers. |
| CMC top of funnel | Viewed (30 days) per company: distinct students who opened its page or a LinkedIn profile from it, next to saved, interest list and applied. |
| Privacy | Anyone listed can remove themselves on a public page that needs no sign-in (its own small Worker, `remove/`), linked from the footer and every person. The CMC sees counts, never student names. The Product team funnel counts real students only. |

## Changed

- Renamed to **Unicorn Bridge**, with a unicorn-on-the-bridge icon in CBS blue.
- Sample data in the browser replaced by a Worker API with a D1 database.
- Tie strength is a rule anyone can read. Everyone shown has a CBS link; a tie is Strong with 2 or more things in common (being a CBS person, a talk at a CBS or club event, a shared past employer, your target function), Warm with one (a CBS person, or a speaker at a club you're in), Light for a speaker whose only link is a talk elsewhere. Because it depends on each student's set-up, two students see different maps. Every metric is defined on the in-app page **How Bridge counts** (footer), which renders `docs/METRICS.md`.
- Companies are never scored or ranked. Every sort is one stated fact.
- People's titles show the role part of their public LinkedIn headline ("CRO @ Headway | ex-Bain" reads "CRO"); the stored data is unchanged.
- A role counts as Unverified only after it misses a scheduled refresh (the CMC's interval plus 3 days, at least 14), so a monthly refresh doesn't hide roles mid-month.

## Removed

- The For You page (sign-in lands on the network map).
- Mock people, roles and activity. For the presentation, the Product team view can load simulated students into the CMC view only, and clears them in one click.

## Not built yet

- Finding newly funded companies automatically. Today the CMC adds them (one form or a CSV upload); automatic discovery needs a paid funding-data feed.
- Connecting a student's own LinkedIn, or a LinkedIn alumni data feed for the CMC.
- Alerts when a saved company has a CBS event coming up.
- Outlook integration, so outreach is sent from Bridge and replies are logged automatically instead of by hand.
- An Anthropic API key for AI title reading, resume parsing and the events import. Everything else works without it.
