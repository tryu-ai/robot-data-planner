"""Independent SQLite recalculation from the archive. No network or shared analysis code."""

from pathlib import Path
import sys
import hashlib
import tarfile
import json
import csv
import sqlite3

D = Path(__file__).resolve().parent
cases = {"full_opus5": "f", "pilot_opus5": "b", "pilot_opus": "a", "pilot_haiku": "c"}
axes = {
    "a": "claude-opus-4-8",
    "b": "claude-opus-5",
    "c": "claude-haiku-4-5",
    "f": "claude-opus-5",
}


def same(x, y):
    if x != y:
        raise ValueError("Independent check disagreed")


def rows(name):
    with (D / (name + ".csv")).open(encoding="utf-8") as r:
        return list(csv.DictReader(r))


def verify(path):
    with path.open("rb") as f:
        same(
            hashlib.file_digest(f, "sha256").hexdigest(),
            "2521a1f6fe90f980450e3a1422f53a513186c75d221e9ff765781d3e42ad4dff",
        )
    target = json.loads((D / "pilots.json").read_text())
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA temp_store=MEMORY")
    db.execute("create table v (m,d,i,n,a,b,y,s,label,primary key(m,d,i))")
    with tarfile.open(path, "r|gz") as tar:
        for f in tar:
            if not f.name.endswith(".jsonl"):
                continue
            name = Path(f.name).stem
            if name == "review_worksheet":
                rec = list(map(json.loads, tar.extractfile(f)))
                same(
                    target["audit"][name],
                    dict(
                        rows=len(rec),
                        withHumanVerdict=len([x for x in rec if x["human_verdict"]]),
                        withHumanCompletion=len(
                            [x for x in rec if x["human_completion"]]
                        ),
                    ),
                )
            if name not in cases:
                continue
            m = cases[name]
            st = line = 0
            ids = set()
            for z in map(json.loads, tar.extractfile(f)):
                key = z["dataset"], z["episode"]
                ids.add(key)
                line += 1
                if z["status"] != "ok":
                    st += 1
                    continue
                same(
                    (z["fps"], z["max_image_dim"], z["prompt_hash"], z["model"]),
                    (30, 512, "9b796de", axes[m]),
                )
                j = z["judgment"]
                n = z["num_frames"]
                desc = hashlib.sha256(
                    json.dumps([z["task"], z["cameras"]], ensure_ascii=True).encode()
                ).digest()
                db.execute(
                    "insert into v values(?,?,?,?,?,?,?,?,?)",
                    (
                        m,
                        *key,
                        n,
                        n * (j["verdict"] == "keep"),
                        n * (j["overall_score"] >= 7),
                        j["overall_score"],
                        z["num_timesteps"],
                        j["verdict"],
                    ),
                )
                # Compare input conditions without storing any free text in the reports.
                if m in "abc":
                    db.execute("create table if not exists eq (d,i,t)")
                    db.execute("insert into eq values(?,?,?)", (*key, desc))
            count, groups, frames = db.execute(
                "select count(*),count(distinct d),sum(n) from v where m=?", (m,)
            ).fetchone()
            same(
                target["audit"][name],
                dict(
                    attempts=line,
                    keys=len(ids),
                    records=count,
                    failedAttempts=st,
                    unresolved=len(ids) - count,
                    groups=groups,
                    frames=frames,
                ),
            )
    same(
        db.execute(
            "select count(*) from (select d,i from eq group by d,i having count(distinct t)>1)"
        ).fetchone()[0],
        0,
    )
    same(
        db.execute(
            "select count(*) from (select d,i from v group by d,i having count(distinct n)>1)"
        ).fetchone()[0],
        0,
    )
    same(
        db.execute(
            "select count(*) from (select d,i from v where m in ('b','f') group by d,i having count(*)>1)"
        ).fetchone()[0],
        0,
    )
    for key, order, strict in [
        ("opus", "ab", True),
        ("opusAllOverlap", "ab", False),
        ("commonOpus", "abc", True),
        ("commonHaikuOld", "cab", True),
        ("commonHaikuNew", "cba", True),
        ("sameSamplesHaikuOld", "ca", True),
        ("sameSamplesHaikuNew", "cb", True),
    ]:
        vals = target["pilots"][key]
        cond = " and ".join(
            "t" + str(i) + ".m='" + s + "'" for i, s in enumerate(order)
        )
        base = (
            " from v t0 join v t1 using(d,i) "
            + ("join v t2 using(d,i) " if len(order) > 2 else "")
            + "where "
            + cond
        )
        also = " and t0.s=t1.s" + (" and t2.s=t0.s" if len(order) > 2 else "")
        match = base + also if strict else base
        joined = db.execute("select count(*)" + base).fetchone()[0]
        same(joined, vals["overlap"])
        same(
            joined - db.execute("select count(*)" + base + also).fetchone()[0],
            vals["unequalSamples"],
        )
        same(
            db.execute("select count(*),count(distinct t0.d)" + match).fetchone(),
            (vals["n"], vals["sourceGroups"]),
        )
        same(
            db.execute(
                "select count(*) from (select t0.d"
                + match
                + " group by t0.d having count(*)>=5)"
            ).fetchone()[0],
            vals["atLeastFive"],
        )
        truth = {
            (a, b): [c, n]
            for a, b, c, n in db.execute(
                "select t0.label,t1.label,count(*),sum(t0.n)" + match + " group by 1,2"
            )
        }
        for i in ("keep", "review", "discard"):
            for j in ("keep", "review", "discard"):
                same(vals["matrix"][i][j], truth.get((i, j), [0, 0]))
    for file in ("comparisons", "decisions", "trials", "held"):
        targets = rows(file)
        same(
            len(targets),
            {"comparisons": 10, "decisions": 30, "trials": 30, "held": 10}[file],
        )
        for row in targets:
            stream = (
                "m='f'"
                if row.get("scope", row.get("policy", "")).split("-")[0] != "withPilot"
                else "m in ('f','b')"
            )
            if file == "comparisons":
                cut = int(row["threshold"])
                for k, x in (("in", ">0"), ("out", "=0")):
                    for part, y in (("In", ">="), ("Out", "<")):
                        qty, amt = db.execute(
                            f"select count(*),coalesce(sum(n),0) from v where {stream} and a{x} and y{y}?",
                            (cut,),
                        ).fetchone()
                        same(
                            (qty, amt),
                            (
                                int(row[k + part + "Episodes"]),
                                int(row[k + part + "Frames"]),
                            ),
                        )
                continue

            def grade(unit, scope):
                num = f"sum(case when {scope} then {unit} else 0 end)*100"
                lim = f"sum(case when {scope} then n else 0 end)*{int(row['rate'])}"
                if file == "held":
                    return f"case when {num}>{lim} then 'Y' else 'N' end"
                return f"case when {num}>{lim} then 'P' when {num}={lim} then 'Z' else 'N' end"

            if file == "decisions":
                split = row["policy"].split("-")[1]
                having = {"all": ">=5", "small": "between 5 and 19", "large": ">=20"}[
                    split
                ]
                mark = grade("a", "1") + "||" + grade("b", "1")
                base = "select * from v where " + stream
                amount = "sum(n)"
            else:
                having = ">=20"
                base = "select *,row_number() over (partition by d order by i) r,row_number() over (partition by d order by i desc) z from v where m='f'"
                tag = row.get("policy", row.get("rule"))
                unit = "a" if tag.startswith("keep") else "b"
                if file == "held":
                    scopes = ["r<=5", "r<=10", "r>10"]
                else:
                    scopes = {
                        "first5": ["r<=5", "r>5"],
                        "last5": ["z<=5", "z>5"],
                        "first10": ["r<=10", "r>10"],
                    }[tag.split("-")[1]]
                mark = "||".join(grade(unit, x) for x in scopes)
                amount = "sum(case when " + scopes[-1] + " then n else 0 end)"
            query = f"select v0,count(*),sum(n0) from (select {mark} v0,{amount} n0 from ({base}) group by d having count(*) {having}) group by v0"
            data = {k: (c, n) for k, c, n in db.execute(query)}
            for k, v in row.items():
                if k.endswith("Groups"):
                    key = k[:-6]
                    same((int(v), int(row[key + "Frames"])), data.pop(key, (0, 0)))
            same(data, {})
        print(file, len(targets), "rows independently verified", flush=True)
    print("All audits and seven pilot matrices verified")
    db.close()


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
