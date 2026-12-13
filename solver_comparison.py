"""Independent integer program on the grouped inventory. SciPy/HiGHS. No training data."""

import csv
import json
from pathlib import Path
import sys
import numpy as np
from scipy.optimize import milp, Bounds, LinearConstraint
from scipy.sparse import csc_matrix

ROOT = Path(__file__).resolve().parent
DEN = 10000
AXES = [1000, 1500, 2000, 2500, 3000, 4000, 5000, 10000]
DATES = [50, 100, 200, 500, 10000]
GRIDS = [
    (z, y, x, w)
    for z in ["episodes", "frames"]
    for y in ["all", "success", "failure"]
    for x in AXES
    for w in DATES
]
INV = list(csv.DictReader((ROOT / "inventory.csv").open(encoding="utf-8")))


def values(which, who):
    return {
        (r["origin"], r["day"]): v
        for r in INV
        if (
            v := sum(
                int(r[s + "_" + which])
                for s in ["success", "failure"]
                if who in {"all", s}
            )
        )
    }


def solve(v, p, q):
    # Variables x[0:n] are cell counts. The last variable is their sum.
    origins = sorted({a for a, b in v})
    days = sorted({b for a, b in v})
    m, n = len(origins) + len(days) + 1, len(v)
    data = np.zeros((m, n + 1), dtype=float)
    for i, (a, b) in enumerate(v):
        data[origins.index(a), i] = DEN
        data[len(origins) + days.index(b), i] = DEN
        data[-1, i] = 1
    data[: len(origins), -1] = -p
    data[len(origins) : -1, -1] = -q
    data[-1, -1] = -1
    upper = np.array(list(v.values()) + [sum(v.values())])
    c = np.zeros(n + 1)
    c[-1] = -1
    low = np.full(m, -np.inf)
    low[-1] = 0
    mat = csc_matrix(data)
    sol = milp(
        c,
        integrality=np.ones(n + 1),
        bounds=Bounds(0, upper),
        constraints=LinearConstraint(mat, low, 0),
        options={"mip_rel_gap": 0, "time_limit": 90, "presolve": True},
    )
    if not sol.success:
        raise ValueError((p, q, sol.message))
    z = sol.x.round().astype(np.int64)
    lhs = mat.astype(np.int64) @ z
    if not (
        np.all(z >= 0)
        and np.all(z <= upper)
        and np.max(lhs) <= 0
        and lhs[-1] == 0
        and sol.mip_gap == 0
    ):
        raise ValueError((p, q, "invalid integer witness", sol.mip_gap))
    return int(z[-1])


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--run":
        for unit, who, p, q in GRIDS:
            v = values(unit, who)
            print(unit, who, p, q, sum(v.values()), solve(v, p, q), flush=True)
    else:
        rows = json.loads((ROOT / "study.json").read_text())["rows"]
        if len(rows) != len(GRIDS):
            raise ValueError("Grid size")
        compared = []
        for rec, params in zip(rows, GRIDS):
            unit, who, p, q = params
            v = values(unit, who)
            if [rec[k] for k in ("unit", "side", "a", "b", "total")] != [
                unit,
                who,
                p,
                q,
                sum(v.values()),
            ]:
                raise ValueError(params)
            z = solve(v, p, q)
            if z > rec["best"]:
                raise ValueError(("feasible result exceeds exact bound", params))
            if z < rec["best"]:
                compared.append([unit, who, p, q, rec["best"], z])
        print(len(rows), "integer programs returned feasible solutions.")
        print(len(compared), "fell below the independently verified maximum.")
        for row in compared:
            print(*row)
