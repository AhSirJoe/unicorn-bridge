# Branch `bridge-real-data`: what changed

A working branch. It does **not** replace `main` or the live Vercel site; nothing merges without the team's review.

**In one line:** the same product, now running on real data (134 NYC startups, about 140 CBS people, 1,156 live roles from 91 job boards) on Cloudflare, with a network map, CMC tools and honest data rules built in.

## Added

| Area | What |
| --- | --- |
| Real data | Seed v3 loaded through a checked import. Funding gaps filled from researched rounds with source links (valuations 69 of 134; the rest show "Not disclosed"). Team-size bands in LinkedIn's ranges ("51-200"), each with a source. |
| Live roles | Weekly refresh from each company's own job board (Greenhouse, Ashby, Lever), NYC and remote US only, plus a "Refresh now" button. Titles read into 8 business functions by rules, with AI for the hard ones. Pay and visa only when the posting states them. |
| Sign-in | Cloudflare Access with a one-time code to a Columbia email. Nothing to manage, no passwords stored. |
| Set-up | Pick several target functions (each defined), job types, sectors, clubs, visa need. Upload a resume (PDF or Word) to fill past employers; the file isn't kept. |
| For You | Your top 3 ways in, each with the role, the warmest CBS person and why, beside a live map of your warm paths. |
| Network map | You at the center, people on rings by tie strength (Strong, Warm, Light), companies outside. Selecting a company lights its paths and lets the rest recede. Classmates who worked there appear too. |
| Company page | Funding with sources, momentum facts (no score), roles filterable by function and job type, "what the CBS people here have in common", CBS history for companies that came to campus, a team-size band. |
| Drafts | Email or a LinkedIn note under 300 characters that names the actual connection; three asks (coffee chat, a question about a role, a scoped project). Mark as sent puts the company in your pipeline and sets a follow-up 5 business days out. |
| Speakers | CBS event speakers and club guests count as ties (reviewed before they show). CBS events feed import with AI to find speakers in panel descriptions. |
| CMC view | Demand vs supply by company, "Companies to approach" with a ready-to-send invitation for a coffee chat or info session, messages this week, companies with no outreach in 90 days, the "busy" threshold, and download/upload of every table. |
| Privacy | Anyone listed can remove themselves at `/remove` (hidden at once). Students see aggregates about alumni, never other students' activity. |

## Changed

- Renamed to **Unicorn Bridge**, with a CBS-blue mark.
- Moved from sample data in the browser to a Worker API with a D1 database. Student actions are saved per user.
- Tie strength is now a rule anyone can read: a CBS link plus shared ground (same past employer, a talk at your club, your target function). Shown as Strong, Warm or Light, never as points.
- Companies are never scored or ranked. Every sort is one stated fact (most CBS people, most recent round, most roles, most raised).

## Removed

- Mock people, roles and activity.
- Simulated activity is gone from every student-facing page. The CMC view can be filled with clearly separate demo students for the presentation and emptied in one click (Product team view).

## Not done yet

- Cloudflare deploy (needs the account owner's login; steps in the README).
- An Anthropic API key, for AI title reading, resume parsing and the events import. Everything else works without it.
- Team-size bands for most companies: fill them through the CMC upload.
