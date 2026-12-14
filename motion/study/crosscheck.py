# SPDX-License-Identifier: Apache-2.0
"""Optional, read-only second implementation. DuckDB and pinned inputs.
No network calls. This script imports the verification utilities next to it.
"""

from pathlib import Path
import argparse
import json
import sys

import duckdb

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
import replay as study  # noqa: E402


def connect():
    return duckdb.connect(
        config={
            "autoinstall_known_extensions": "false",
            "autoload_known_extensions": "false",
            "threads": 2,
            "memory_limit": "950MB",
        }
    )


def case(db, folder):
    head, _, files = study.retrieve(folder, False)
    names = json.loads(head.read_bytes())["features"]["observation.state"]["names"]
    study.checked(names[13] == "left_joint_6.pos")
    db.read_parquet([str(p) for p in files]).create_view("all_data")
    # List positions start at 1 in this SQL dialect. Subtract the running
    # count of just the zero samples from the episode frame number.
    rows = db.execute("""
      WITH selected AS (
         SELECT episode_index AS eid,frame_index AS i, "timestamp" AS t,
                action[14] AS a, "observation.state"[14] AS s
         FROM all_data
      ), across AS (
         SELECT eid,max(abs(t-i/30.0)) AS error,count(*) AS frames,
                sum((a=0)::INT) AS action_zeros FROM selected GROUP BY eid
      ), tagged AS (
         SELECT eid,i,t,i-row_number() OVER(PARTITION BY eid ORDER BY i) AS grp
         FROM selected WHERE s=0
      ), runs AS (
         SELECT eid,grp,min(i) AS first_at, count(*) AS n,max(t)-min(t) AS span
         FROM tagged GROUP BY eid,grp
      ), episode AS (
         SELECT eid, sum(n) AS total_zeros, max(n) AS longest,
                first(first_at ORDER BY n DESC,first_at ASC) AS earliest,
                max(span) AS seconds FROM runs GROUP BY eid
      )
      SELECT eid,frames,coalesce(total_zeros,0), coalesce(longest,0), earliest,seconds,error,action_zeros
      FROM across LEFT JOIN episode USING(eid) ORDER BY eid
    """).fetchall()
    recorded = json.loads((BASE / "rows.json").read_bytes())
    intervals = {r[0]: r for r in recorded["rows"] if r[1] == 13}
    study.checked([x[0] for x in rows] == list(range(1200)))
    for eid, n, zero, length, first, _, _, _ in rows:
        if zero:
            study.checked(intervals[eid][2:6] == [n, zero, length, first])
        else:
            study.checked(eid not in intervals)
    study.checked(sum(x[1] for x in rows) == 3254196)
    study.checked(sum(x[7] for x in rows) == 0)
    study.checked(max(x[6] for x in rows) < 0.00003)
    sub = [x for x in rows if 669 <= x[0] <= 678 or 883 <= x[0] <= 911]
    study.checked(len(sub) == 39 and min(x[3] for x in sub) == 729)
    return dict(
        episodes=len(rows),
        reported=len(sub),
        zeros=sum(x[2] for x in sub),
        shortestOfLongestRunsInSamples=min(x[3] for x in sub),
        minimumOfLargestTimestampSpans=round(min(x[5] for x in sub), 5),
        maxTimestampDeviationSeconds=round(max(x[6] for x in rows), 7),
    )


def differences(db, place):
    picked, _, _ = study.selection(place)
    cases = []
    parts = total = required = 0
    for _, head, meta, entries in picked:
        for e in entries:
            study.payload(place, e)
        frame = [place / "blobs" / e[2] for e in entries]
        for p in frame:
            with p.open("rb") as f:
                f.seek(-8, 2)
                span = int.from_bytes(f.read(4), "little")
            parts += 1
            total += p.stat().st_size
            required += 12 + span
        claimed = study.pointers(study.table(meta, study.FIELDS))
        present = {e[3]: study.row_count(p) for e, p in zip(entries, frame)}
        if claimed == present:
            continue
        db.execute(
            """CREATE OR REPLACE TEMP TABLE x AS
             SELECT episode_index eid,frame_index fid, "index" ix, action act,
                    "observation.state" obs, filename part
             FROM read_parquet(?, filename=true)""",
            [[str(p) for p in frame]],
        )
        n, ids, positions, unexpected = db.execute(
            """
             SELECT count(*), count(DISTINCT eid),count(DISTINCT ix),
                    count(*) FILTER(WHERE eid>=?) FROM x
        """,
            [head["episodes"]],
        ).fetchone()
        pairs, a, s, ep, fi = db.execute("""
             SELECT count(*),count(*) FILTER(WHERE l.act!=r.act),
                    count(*) FILTER(WHERE l.obs!=r.obs),count(*) FILTER(WHERE l.eid!=r.eid),
                    count(*) FILTER(WHERE l.fid!=r.fid)
             FROM x l JOIN x r USING(ix) WHERE l.part<r.part
        """).fetchone()
        cases.append(
            dict(
                expected=head["frames"],
                rows=n,
                episodes=ids,
                distinctGlobalPositions=positions,
                rowsBeyondExpectedEpisodeIDs=unexpected,
                crossFilePairs=pairs,
                differentActions=a,
                differentStates=s,
                differentEpisodeIDs=ep,
                differentFrameIDs=fi,
            )
        )
    return dict(
        parts=parts,
        bytes=total,
        requestedMarkerAndFooterBytes=required,
        cases=sorted(cases, key=lambda v: v["expected"]),
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--extension", action="store_true")
    a = p.parse_args()
    try:
        study.frozen()
        db = connect()
        subset = "extension" if a.extension else "case"
        data = (differences if a.extension else case)(db, a.directory)
        study.checked(
            data == json.loads((BASE / "independent.json").read_bytes())[subset]
        )
        print(json.dumps(data, indent=2))
    except Exception as e:
        raise SystemExit(
            "Second check unavailable (" + type(e).__name__ + ")."
        ) from None


if __name__ == "__main__":
    main()
