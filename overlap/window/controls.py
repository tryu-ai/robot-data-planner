"""Use three small, pinned, public datasets as negative controls.
No video, policy or private snapshots. Leave the source tables unchanged.
"""

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import os
import json
import argparse
from hashlib import sha256
from dataclasses import asdict

SOURCES = {
    "pusht": "b1c3ecbae7f244acc039a3dbc255a00dad1372b9",
    "aloha_sim_transfer_cube_human": "6a43d500f101255823a9d2b9dc244eeb01a2cd31",
    "aloha_sim_insertion_human": "cc571a3c661df81b566dbfde3d5c1e85fcdf7884",
}


STAMP = Path(__file__).with_name("control-files.json")


def get(folder):
    import httpx

    folder.mkdir(exist_ok=False)

    def one(kv):
        key, rev = kv
        repo = "lerobot/" + key
        api = "https://huggingface.co/api/datasets/" + repo
        with httpx.Client(timeout=55, follow_redirects=True) as client:
            meta = client.get(api + "/revision/" + rev).raise_for_status().json()
            assert meta["sha"] == rev and meta["cardData"]["license"] in (
                "mit",
                "apache-2.0",
            )
            rows = []
            names = sorted(
                s["rfilename"]
                for s in meta["siblings"]
                if s["rfilename"].startswith(("meta/", "data/"))
            )
            assert len(names) < 12 and names == [
                r["path"] for r in json.loads(STAMP.read_bytes())[key]["files"]
            ]
            for name in names:
                assert ".." not in name and name.endswith((".parquet", ".json"))
                url = (
                    "https://huggingface.co/datasets/"
                    + repo
                    + "/resolve/"
                    + rev
                    + "/"
                    + name
                )
                dest = folder / key / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                with client.stream("GET", url) as res:
                    res.raise_for_status()
                    h = sha256()
                    with dest.open("xb") as out:
                        for part in res.iter_bytes():
                            h.update(part)
                            out.write(part)
                            assert out.tell() <= 24_000_000
                rows.append(
                    dict(path=name, size=dest.stat().st_size, sha=h.hexdigest())
                )
        return key, dict(revision=rev, files=rows)

    with ThreadPoolExecutor(3) as pool:
        rec = dict(pool.map(one, SOURCES.items()))
    assert rec == json.loads(STAMP.read_bytes())
    return rec


def verify(folder):
    receipt = json.loads(STAMP.read_bytes())
    for name, rev in SOURCES.items():
        entry = receipt[name]
        assert entry["revision"] == rev
        found = {
            p.relative_to(folder / name).as_posix()
            for sub in ("data", "meta")
            for p in (folder / name / sub).rglob("*")
            if p.is_file()
        }
        assert found == {r["path"] for r in entry["files"]}
        for row in entry["files"]:
            data = (folder / name / row["path"]).read_bytes()
            assert len(data) == row["size"] and sha256(data).hexdigest() == row["sha"]


def test(folder):
    from lerobot.datasets.lerobot_dataset import LeRobotDataset
    from lerobot.datasets.sampler import EpisodeAwareSampler
    from window_check import inspect_windows
    from collections import Counter

    out = {}
    for k, rev in SOURCES.items():
        root = folder / k
        cfg = json.loads((root / "meta/info.json").read_bytes())
        count = cfg["total_episodes"]
        runs = []
        for ids in [None, list(range(count)), [count - 1, 0, count // 2]]:
            ds = LeRobotDataset(
                repo_id="lerobot/" + k,
                episodes=ids,
                root=root,
                revision=rev,
                download_videos=False,
                video_backend="pyav",
                token=False,
            )
            a = inspect_windows(ds, width=93, batch_size=257)
            assert (
                a.ok
                and a.review == 0
                and a.missing_keys == a.duplicate_keys == a.different_labels == 0
            )
            m = ds.meta.episodes
            seq = EpisodeAwareSampler(
                m["dataset_from_index"],
                m["dataset_to_index"],
                episode_indices_to_use=ds.episodes,
                absolute_to_relative_idx=ds.absolute_to_relative_idx,
                drop_n_first_frames=0,
                drop_n_last_frames=93,
                shuffle=False,
            )
            marks = list(seq)
            assert len(seq) == len(marks) == a.possible == len(set(marks))
            tab = ds.reader.hf_dataset.select_columns(
                ["episode_index", "index", "frame_index"]
            ).with_format("arrow")[:]
            j = tab["episode_index"].to_numpy()
            i = tab["index"].to_numpy()
            f = tab["frame_index"].to_numpy()
            x = Counter(int(j[p]) for p in marks)
            expected = {
                i: max(0, int(t) - 93)
                for i, t in enumerate(m["length"])
                if ids is None or i in ids
            }
            assert x == Counter(expected)
            offsets = [int(p) for p in m["dataset_from_index"]]
            for p in marks:
                assert f[p] < expected[j[p]] and i[p] == offsets[j[p]] + f[p]
            runs.append(
                dict(
                    mode="none"
                    if ids is None
                    else "all"
                    if len(ids) == count
                    else "three",
                    sampler=len(marks),
                    audit=asdict(a),
                )
            )
        assert runs[0]["audit"] == runs[1]["audit"]
        out[k] = runs
    return out


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O.")
    os.umask(0o077)
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--fetch", action="store_true")
    args = p.parse_args()
    if args.fetch:
        record = get(args.folder)
    else:
        from tempfile import TemporaryDirectory

        for item in (
            "HF_HUB_OFFLINE",
            "HF_HUB_DISABLE_TELEMETRY",
            "HF_HUB_DISABLE_IMPLICIT_TOKEN",
            "HF_DATASETS_OFFLINE",
            "HF_DATASETS_DISABLE_PROGRESS_BARS",
        ):
            os.environ[item] = "1"
        with TemporaryDirectory() as scratch:
            os.environ["HF_HOME"] = scratch
            verify(args.folder)
            record = test(args.folder.resolve())
            verify(args.folder)
    print(json.dumps(record, sort_keys=True, indent=2))
