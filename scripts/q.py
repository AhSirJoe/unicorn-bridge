# Read-only query helper for the local D1 database: python3 -I scripts/q.py "SQL"
import sqlite3, sys, glob, os
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".wrangler/state/v3/d1/miniflare-D1DatabaseObject")
db = [f for f in glob.glob(os.path.join(root, "*.sqlite")) if not f.endswith("metadata.sqlite")][0]
con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
for sql in sys.argv[1:]:
    cur = con.execute(sql)
    cols = [d[0] for d in cur.description]
    for row in cur.fetchall():
        print(" | ".join(f"{c}={v}" for c, v in zip(cols, row)))
    print("--")
