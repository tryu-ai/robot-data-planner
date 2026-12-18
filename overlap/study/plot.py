"""Draw an illustrative action trace from the numeric two-ID fixture."""

import argparse
from pathlib import Path
import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq


def load(folder, k, e):
    p = folder / f"data/chunk-000/file-{k:03d}.parquet"
    tbl = pq.read_table(p, columns=["episode_index", "frame_index", "action.original"])
    t = tbl.filter(pc.equal(tbl["episode_index"], e))
    assert np.array_equal(t["frame_index"].to_numpy(), np.arange(len(t)))
    return (
        pc.list_flatten(t["action.original"].combine_chunks()).to_numpy().reshape(-1, 7)
    )


def line(values, x, y, bins, width, color):
    # Average short windows for the diagram. Comparisons use every frame.
    means = [
        float(z.mean()) for z in np.array_split(values[:, 0].astype(np.float64), bins)
    ]
    assert min(means) > 0.25 and max(means) < 0.85
    points = " ".join(
        "%d,%d" % (round(x + i * width / (bins - 1)), round(y - 148 * (v - 0.25)))
        for i, v in enumerate(means)
    )
    return f'<polyline points="{points}" fill="none" stroke="{color}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>'


def draw(folder):
    indexed = load(folder, 47, 52973)
    added = load(folder, 86, 52973)
    held = load(folder, 47, 53014)
    assert (len(indexed), len(added), len(held)) == (255, 632, 632)
    assert np.array_equal(added, held)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="800" height="350" viewBox="0 0 800 350" role="img">
<title>Training ID 52973 contains a second run matching validation ID 53014</title>
<desc>The first action component is averaged over short windows. The two long traces match across the 632 frames.</desc>
<rect width="800" height="350" rx="14" fill="#f7f6ef"/>
<g font-family="ui-monospace, monospace" fill="#142d34" font-size="23">
<rect x="337" y="24" width="441" height="264" rx="10" fill="#d8ebe1"/>
<g font-size="18" font-weight="bold" letter-spacing="1">
<text x="22" y="70">TRAIN</text>
<text x="22" y="215">VALID</text>
</g>
<text x="22" y="105" font-size="30" font-weight="bold">52973</text>
<text x="22" y="250" font-size="30" font-weight="bold">53014</text>
<text x="217" y="47" text-anchor="middle">047 · 255</text>
<text x="557" y="47" text-anchor="middle">086 · 632</text>
<text x="557" y="187" text-anchor="middle">047 · 632</text>
<g stroke="#97b0a7" stroke-width="1">
<path d="M135 142H300 M355 142H759 M355 282H759"/>
<path stroke-dasharray="4 6" d="M355 61V282 M759 61V282"/>
</g>
{line(indexed, 135, 141, 40, 165, "#a14625")}
{line(added, 355, 141, 98, 404, "#006953")}
{line(held, 355, 281, 98, 404, "#006953")}
<g font-size="20">
<text x="22" y="327">action.original[0]</text>
<text x="775" y="327" text-anchor="end">file · frames</text>
</g>
</g>
</svg>
"""


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input", type=Path)
    p.add_argument("output", type=Path)
    a = p.parse_args()
    with a.output.open("x", encoding="utf-8") as out:
        out.write(draw(a.input))
