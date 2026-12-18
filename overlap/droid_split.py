"""Check a proposed split on lerobot/droid_1.0.1 at 71da9dcba3, offline.

Uses matches.json next to this file. No third-party modules or dataset required.
    python droid_split.py
    python droid_split.py --split ids.json
    python droid_split.py --last 19132
    python droid_split.py --every 5 --lang zh
"""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import sys

REV = "71da9dcba338f53889907ac5762a2ebc6c2e55ff"
PIN = "e4768c25e114fb7fe37709097348e7f1642515fa06f66b683e8f4053fcebe20a"
N = 95658
SAMPLE = {"train": [52973, 74294, 95616], "validation": [53014, 74335, 95657]}


class Invalid(ValueError):
    pass


def unique(entries):
    result = {}
    for k, v in entries:
        if k in result:
            raise Invalid("Duplicate JSON field")
        result[k] = v
    return result


def decode(path):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != PIN:
        raise Invalid("Unexpected matches.json for this revision")
    m = json.loads(raw)
    same = base64.b64decode(m["with_task_bits"], validate=True)
    links = {}
    for t in (False, True):
        pairs = {}
        for a, b in m["with_task_pairs" if t else "motion_pairs"]:
            pairs[a] = b
            pairs[b] = a
        extra = {}
        for i in range(m["first"], m["last"] + 1):
            q, r = divmod(i - m["first"], 8)
            if not t or (same[q] >> r) & 1:
                extra[i] = i + m["shift"]
        links[t] = (pairs, extra)
    return links


def read(value):
    if not isinstance(value, dict):
        raise Invalid("Use a JSON object")
    fields = set(value) - {"train"}
    if (
        "train" not in value
        or len(fields) != 1
        or not fields <= {"validation", "val", "test"}
    ):
        raise Invalid("Provide train and one of validation, val or test")

    def ids(k):
        v = value[k]
        if (
            not isinstance(v, list)
            or not v
            or any(type(i) is not int or not 0 <= i < N for i in v)
        ):
            raise Invalid("Use nonempty lists of integers from 0 to 95657")
        s = set(v)
        if len(s) != len(v):
            raise Invalid("Duplicate ID")
        return s

    train, valid = ids("train"), ids(next(iter(fields)))
    if not train.isdisjoint(valid):
        raise Invalid("Train and validation must use disjoint IDs")
    return train, valid


def count(train, valid, links, examples):
    """Count each indexed validation ID once, assigning baseline first."""
    pairs, extra = links
    old = {v: pairs[v] for v in valid if pairs.get(v) in train}
    add = {}
    for i, v in extra.items():
        if i in train:
            for candidate in (v, pairs.get(v)):
                if candidate in valid and candidate not in old:
                    add.setdefault(candidate, i)

    def sample(d):
        return [dict(training_id=d[v], validation_id=v) for v in sorted(d)[:examples]]

    return dict(
        already_in_train=len(old),
        additional_if_globbed=len(add),
        combined=len(add) + len(old),
        examples_indexed=sample(old),
        examples_additional=sample(add),
    )


def check(split, examples=3, links=None):
    if type(examples) is not int or examples < 0:
        raise Invalid("Choose a nonnegative number of examples")
    train, valid = read(split)
    if links is None:
        links = decode(Path(__file__).resolve().with_name("matches.json"))
    return dict(
        revision=REV,
        train_ids=len(train),
        validation_ids=len(valid),
        motion=count(train, valid, links[False], examples),
        motion_and_task=count(train, valid, links[True], examples),
    )


def show(r, zh):
    def t(en, cn):
        return cn if zh else en

    print("lerobot/droid_1.0.1 @ " + r["revision"][:10])
    if r["mode"] == "example":
        print(
            t("Three known matches, chosen for illustration.", "选了三对已知的例子。")
        )
    elif r["mode"] == "every":
        print(
            t(
                f"Hold out IDs divisible by {r['every']}.",
                f"留出编号能被 {r['every']} 整除的片段。",
            )
        )
    elif r["mode"] == "last":
        print(t("Last IDs held out.", "按编号从末尾留出。"))
    print(
        t("Indexed validation episodes", "索引中的验证片段"),
        format(r["validation_ids"], ","),
    )
    print(
        t(
            "                               indexed  +extra   total",
            "                          只读索引    目录新增    合计",
        )
    )
    for k, label in [
        ("motion", t("Joint positions + actions", "关节和动作")),
        ("motion_and_task", t("Also same task index", "加上任务编号")),
    ]:
        c = r[k]
        print(
            f"{label:<27} {c['already_in_train']:8,} {c['additional_if_globbed']:7,} {c['combined']:7,}"
            if not zh
            else f"{label}{'　' * (8 - len(label))} {c['already_in_train']:9,} {c['additional_if_globbed']:11,} {c['combined']:9,}"
        )
    for k, label in [
        ("examples_indexed", t("indexed", "索引内")),
        ("examples_additional", t("extra", "额外文件")),
    ]:
        for row in r["motion"][k]:
            i, v = row["training_id"], row["validation_id"]
            print(
                t(
                    f"  train {i} ({label}) and validation {v} have the same motion.",
                    f"  训练 {i}（{label}）和验证 {v} 的动作相同。",
                )
            )
    print(
        t(
            "Check which files your loader reads. Video and model accuracy are outside this comparison.",
            "先核对训练时读了哪些文件。这里没有比较视频，也没测模型分数。",
        )
    )


def main(argv=None):
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--split", type=Path)
    group.add_argument("--every", type=int)
    group.add_argument("--last", type=int)
    parser.add_argument("--examples", type=int, default=3)
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--lang", choices=["en", "zh"], default="en")
    a = parser.parse_args(argv)
    split = SAMPLE
    mode = "example"
    try:
        if a.split is not None:
            mode = "split"
            split = json.loads(
                a.split.read_text(encoding="utf-8-sig"), object_pairs_hook=unique
            )
        elif a.every is not None or a.last is not None:
            if a.every is not None:
                if not 2 <= a.every <= N:
                    raise Invalid("Choose an interval from 2 to 95658")
                mode = "every"
                held = list(range(0, N, a.every))
            else:
                if not 0 < a.last < N:
                    raise Invalid("Hold out between 1 and 95657 episodes")
                mode = "last"
                held = list(range(N - a.last, N))
            split = dict(train=sorted(set(range(N)).difference(held)), validation=held)
        result = check(split, examples=a.examples)
        result["mode"] = mode
        if mode == "every":
            result["every"] = a.every
    except (ValueError, OSError, RecursionError) as e:
        print(
            str(e)
            if isinstance(e, Invalid)
            else "Cannot read the split or matches.json",
            file=sys.stderr,
        )
        return 2
    if a.json:
        print(json.dumps(result, indent=2))
    else:
        show(result, a.lang == "zh")
    return int(mode == "split" and result["motion"]["combined"] > 0)


if __name__ == "__main__":
    sys.exit(main())
