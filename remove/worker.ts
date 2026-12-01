/*
 * Public opt-out (BRD Section 5): anyone listed can ask to be removed without signing in.
 * The app sits behind Cloudflare Access (Columbia emails only), so this page runs as its own
 * small Worker with no sign-in. It shares the app's database: a matching person is hidden
 * right away, and the team confirms every request within 48 hours.
 */
interface Env {
  DB: D1Database;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clip = (s: FormDataEntryValue | null, n: number) => String(s ?? "").trim().slice(0, n);

function page(body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ask to be removed · Unicorn Bridge</title><meta name="robots" content="noindex">
<style>
:root{--bg:#f4f3ef;--panel:#fff;--ink:#16202e;--muted:#5d6675;--line:#dedbd2;--accent:#2b5cb8;--good:#2f6b3f}
@media (prefers-color-scheme:dark){:root{--bg:#12161d;--panel:#1a2029;--ink:#eef1f5;--muted:#9aa4b2;--line:#2c3440;--accent:#7aa2ec;--good:#8fcf9f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:560px;margin:40px auto;padding:0 16px}.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:28px}
.brand{font-weight:700;margin-bottom:18px;display:block}h1{font-size:26px;margin:0 0 10px}p{color:var(--muted);margin:0 0 16px}
label{display:block;margin:0 0 14px;font-weight:600;font-size:14px}label span{color:var(--muted);font-weight:400}
input,textarea{display:block;width:100%;margin-top:6px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:inherit}
textarea{min-height:70px}button{background:var(--accent);color:#fff;border:0;border-radius:8px;padding:11px 18px;font:inherit;font-weight:600;cursor:pointer}
.ok{color:var(--good);font-weight:600}.err{color:#b3261e;font-weight:600}
</style></head><body><main><div class="panel"><span class="brand">Unicorn Bridge</span>${body}</div></main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );
}

const FORM = (err = "") => `
<h1>Ask to be removed</h1>
<p>Unicorn Bridge is a Columbia Business School student project that helps CBS students find people at New York startups. It lists public professional information only: name, title and a public profile link. If you'd rather not appear, tell us here. You'll be hidden everywhere within 48 hours. No sign-in needed.</p>
${err ? `<p class="err">${esc(err)}</p>` : ""}
<form method="post">
<label>Your name<input name="name" required maxlength="120" autocomplete="name"></label>
<label>Your LinkedIn profile URL <span>(helps us find you)</span><input name="linkedinUrl" maxlength="300" placeholder="https://www.linkedin.com/in/…"></label>
<label>Email to confirm <span>(optional)</span><input name="contactEmail" type="email" maxlength="200" autocomplete="email"></label>
<label>Anything else <span>(optional)</span><textarea name="note" maxlength="1000"></textarea></label>
<button type="submit">Remove me from Bridge</button>
</form>`;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname !== "/") return Response.redirect(new URL("/", url).toString(), 302);
    if (req.method === "GET") return page(FORM());
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

    const f = await req.formData();
    const name = clip(f.get("name"), 120);
    const linkedinUrl = clip(f.get("linkedinUrl"), 300);
    const contactEmail = clip(f.get("contactEmail"), 200);
    const note = clip(f.get("note"), 1000);
    if (!name) return page(FORM("Please give your name."), 400);

    const person = linkedinUrl
      ? await env.DB.prepare("SELECT id FROM person WHERE lower(rtrim(linkedin_url, '/')) = lower(rtrim(?, '/'))").bind(linkedinUrl).first<{ id: string }>()
      : await env.DB.prepare("SELECT id FROM person WHERE lower(name) = lower(?)").bind(name).first<{ id: string }>();
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO removal_request (id, name, linkedin_url, contact_email, note, person_id, status, created) VALUES (?, ?, ?, ?, ?, ?, 'Open', ?)")
      .bind(`rm-${crypto.randomUUID().slice(0, 12)}`, name, linkedinUrl || null, contactEmail || null, note || null, person?.id ?? null, now)
      .run();
    if (person) await env.DB.prepare("UPDATE person SET opted_out = 1, opted_out_at = ? WHERE id = ?").bind(now, person.id).run();

    return page(`<h1>Request received</h1><p class="ok">${
      person ? "We found your listing and hid it right away." : "Thanks. We'll find your listing and hide it within 48 hours."
    }</p><p>The team confirms every request within 48 hours.</p>`);
  },
};
