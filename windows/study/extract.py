"""Read just four pinned files. No account, network requests, video, coordinates or identifiers from the camera."""

from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import pyarrow.parquet as pq

HASHES = {
    "data/chunk-000/file-000.parquet": "1834a43a26a0ae0e317a9d7576d75ae3ad20830fc6958795a2f732e5b5f96fb6",
    "meta/episodes/chunk-000/file-000.parquet": "831656f5b91e41adef811c93043b03790e5f0eb6ba33cb81ebf732643765097b",
    "meta/info.json": "17fa255bf2e668470974dbb1de54459561871f8fefe9dc95411e6aec0fea5141",
    "meta/episodes_info.json": "2d3d35553eb7ea9af1067e6463c615b76331987cd7ea41a8b320ac125c311f03",
}


def require(cond, reason):
    if not cond:
        raise ValueError(reason)


def read(folder: Path):
    for name, digest in HASHES.items():
        p = folder / name
        require(
            p.is_file()
            and not p.is_symlink()
            and p.stat().st_size < 35_000_000
            and hashlib.sha256(p.read_bytes()).hexdigest() == digest,
            name,
        )
    info = json.loads((folder / "meta/info.json").read_bytes())
    rate = info["fps"]
    require(
        (rate, info["total_frames"], info["total_episodes"]) == (15, 10827, 106),
        "unexpected dimensions",
    )
    require(
        info["features"]["observation.hands.valid"]["names"] == ["left", "right"],
        "hand order",
    )
    joints = info["features"]["observation.hands.kp3d_status"]["names"]
    require(
        len(joints) == 42
        and all(
            name.startswith("left_" if j < 21 else "right_")
            for j, name in enumerate(joints)
        ),
        "joint order",
    )
    meta = (
        pq.ParquetFile(folder / "meta/episodes/chunk-000/file-000.parquet")
        .read(
            columns=[
                "episode_index",
                "length",
                "dataset_from_index",
                "dataset_to_index",
            ]
        )
        .to_pylist()
    )
    groups = json.loads((folder / "meta/episodes_info.json").read_bytes())
    require(len(meta) == len(groups) == 106, "step count")
    frames = (
        pq.ParquetFile(folder / "data/chunk-000/file-000.parquet")
        .read(
            columns=[
                "episode_index",
                "frame_index",
                "index",
                "timestamp",
                "observation.hands.valid",
                "observation.hands.kp3d_status",
            ]
        )
        .to_pylist()
    )
    require(len(frames) == info["total_frames"], "row count")
    group_codes = {}
    start = 0
    for i, (episode, detail) in enumerate(zip(meta, groups)):
        require(
            i == episode["episode_index"] == detail["episode_index"], "episode order"
        )
        n = episode["length"]
        require(
            n == detail["frames"]
            and n > 0
            and episode["dataset_from_index"] == start
            and episode["dataset_to_index"] == start + n,
            "bounds",
        )
        label = detail["source"]["video"]
        code = group_codes.setdefault(label, chr(65 + len(group_codes)))
        normal = []
        direct = []
        for j in range(n):
            record = frames[start + j]
            require(
                (record["episode_index"], record["frame_index"], record["index"])
                == (i, j, start + j)
                and abs(record["timestamp"] - j / rate) < 0.0001,
                "frame clock or order",
            )
            fields = record["observation.hands.valid"]
            status = record["observation.hands.kp3d_status"]
            require(len(fields) == 2 and all(f in (0, 1) for f in fields), "valid mask")
            require(
                len(status) == 42 and all(s in (0, 1, 2) for s in status), "joint mask"
            )
            flag = int(fields[0]) + 2 * int(fields[1])
            normal.append(str(flag))
            direct.append(
                str(
                    flag
                    & (
                        int(all(v == 1 for v in status[:21]))
                        + 2 * int(all(v == 1 for v in status[21:]))
                    )
                )
            )
        require(
            abs((n - normal.count("0")) / n - detail["any_hand"]) <= 0.00051
            and abs(normal.count("3") / n - detail["two_hands"]) <= 0.00051,
            "summary disagrees",
        )
        yield {
            "id": i,
            "group": code,
            "mask": "".join(normal),
            "direct": "".join(direct),
        }
        start += n
    require(
        start == len(frames) and len(group_codes) == 6, "source group count or total"
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("root", type=Path)
    cli.add_argument(
        "--out",
        type=Path,
        help="Optional new file. Without it check the bundled masks.",
    )
    args = cli.parse_args()
    records = list(read(args.root))
    text = json.dumps(records, indent=2) + "\n"
    if args.out:
        with args.out.open("x", encoding="utf-8", newline="\n") as output:
            output.write(text)
    else:
        require(
            Path(__file__).with_name("steps.json").read_text(encoding="utf-8") == text,
            "expected masks differ",
        )
    print(
        len(records),
        sum(len(r["mask"]) for r in records),
        hashlib.sha256(text.encode()).hexdigest(),
    )


if __name__ == "__main__":
    main()
