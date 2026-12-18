"""Reconstruct the paired counts independently in DuckDB."""

from pathlib import Path
import argparse
import json
import numpy as np
import duckdb


def check(parts, report):
    db = duckdb.connect(":memory:")
    db.execute("set threads=4")
    db.execute("set memory_limit='1050MB'")
    db.execute("set enable_external_access = false")

    def read(which):
        seen = []
        for f in sorted(parts.glob("d*.json")):
            js = json.loads(f.read_text())
            for ep, n, a, b in js["records"]:
                seen.append([int(f.stem[1:]), ep, n, a, b][which])
        return seen

    ds = np.rec.fromarrays(
        [read(i) for i in range(5)], names=["shard", "ep", "n", "s", "v"]
    )
    assert len(ds) == 95658 + 42644
    mappings = {
        k: ds[k].astype(object) if k in "sv" else ds[k].astype(np.int64)
        for k in ds.dtype.names
    }
    # Transfer in-memory arrays, do not register any data directory.
    db.execute(
        """CREATE TABLE episodes AS
    SELECT unnest(?::INT[]) AS shard,unnest(?::INT[]) AS ep,
     unnest(?::INT[]) AS n,unnest(?::VARCHAR[]) AS s, unnest(?::VARCHAR[]) AS v""",
        [mappings[k].tolist() for k in ds.dtype.names],
    )
    db.execute("""create table orig as select * from episodes where shard<=85""")
    db.execute("""create table extra as select * from episodes where shard>=86""")
    matches = db.execute("""select a.ep-b.ep as delta,count(*),sum(a.n)
    from orig a join extra b using(n,s,v)
    group by delta order by count(*) desc,delta""").fetchall()
    assert matches[0] == (41, 42644, 12365088)
    by_number = db.execute(
        """select count(*) from orig o inner join extra e using(ep,n,s,v)"""
    ).fetchone()[0]
    assert by_number == 0
    db.execute("""create table pairs as
      select distinct o.ep as held, a.ep as candidate, a.shard>=86 as orphan
      from orig o join episodes a using(n,s,v) where o.ep<>a.ep""")

    def run(val):
        db.execute(
            "create or replace table selected as select unnest(?::int[]) as i",
            [val.tolist()],
        )
        x = db.execute("""with tested as (
          select held, bool_or(not orphan) original, bool_or(orphan) outside
          from pairs semi join selected v on v.i=held
              anti join selected w on w.i=candidate
          group by held )
          select count(*) filter(where original), count(*) filter(where outside and not original), count(*) from tested""").fetchone()
        return [len(val), *map(int, x)]

    ids = np.arange(95658)
    results = {
        "ordered": run(ids[-19132:]),
        "mod": [run(ids[ids % 5 == k]) for k in range(5)],
        "random": [
            run(np.random.Generator(np.random.PCG64(k)).permutation(95658)[-19132:])
            for k in range(100)
        ],
    }
    for name, data in results.items():
        assert data == report["splits"][name], name
    print("All 106 splits agree, including base and incremental counts.")
    return dict(
        duckdb=duckdb.__version__,
        splits=106,
        matched_same_id=by_number,
        top_offset=matches[0],
        other_full_key_matches=sum(x[1] for x in matches[1:]),
        rows=db.execute("select count(*),sum(n)from episodes").fetchone(),
        all_tests_passed=True,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("motion", type=Path)
    p.add_argument("report", type=Path)
    p.add_argument("--save", type=Path)
    a = p.parse_args()
    result = check(a.motion, json.loads(a.report.read_bytes()))
    if a.save:
        with a.save.open("x") as out:
            json.dump(result, out, indent=2)
    print(result)
