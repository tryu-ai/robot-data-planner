// SPDX-License-Identifier: Apache-2.0
"use strict";
// Only pinned derived public numbers enter this section.
const PublicLocations = (() => {
  const L = typeof module !== "undefined" && module.exports ? require("./locations.js") : Locations;
  const pin = "86958911c0f959db2bbbdb107eb3e17c5f9c798e";
  const repo = "HuggingFaceVLA/libero";
  const origin = "https://huggingface.co/datasets/" + repo;
  const old = "1595a93b43aa055e55c127a4f0b4a99bb8035447",
    current = "a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4";
  function target(sha) {
    if (![pin, old, current].includes(sha)) L.fail("example");
    const name = sha === pin ? repo : "lerobot/libero";
    return { name, link: "https://huggingface.co/datasets/" + name, sha };
  }
  function variant(base, other, id) {
    if (id === "inline") return base;
    if (other.before !== old || other.after !== current || !["before", "after"].includes(id))
      L.fail("example");
    const listed = id === "after" ? other.fixed : other.previous;
    return {
      sha: other[id],
      files: other.files,
      locations: base.locations.map(([n, , at, offset], i) => [n, listed[i], at, offset]),
    };
  }
  const fileUrl = (f, sha = pin) => target(sha).link + "/blob/" + sha + "/" + L.path(f.c, f.f);
  function expand(data) {
    target(data.sha);
    if (data.files.length !== 377 || data.locations.length !== 1693) L.fail("example");
    const files = data.files.map(([rows, size, hash], f) => {
      if (!/^[a-f0-9]{64}$/.test(hash) || !L.uint(size) || !L.uint(rows)) L.fail("example");
      return { c: 0, f, rows, size, hash };
    });
    let g = 0;
    const runs = [],
      rows = [];
    const starts = [];
    let sum = 0;
    for (const f of files) {
      starts.push(sum);
      sum += f.rows;
    }
    for (const [id, [n, listed, found, offset]] of data.locations.entries()) {
      if (
        !L.uint(n) ||
        offset + n > files[found].rows ||
        !files[listed] ||
        g !== starts[found] + L.uint(offset)
      )
        L.fail("example");
      rows.push({ id, chunk: 0, file: listed, n, from: g });
      runs.push({ id, c: 0, f: found, start: offset, n, global: g, frame: 0, ordered: true });
      g += n;
    }
    if (g !== sum || sum !== 273465) L.fail("example");
    const result = L.compare(
      { status: "aligned", rows, s: { declaredEpisodes: rows.length, declaredFrames: g } },
      files,
      runs,
    );
    return { ...result, totalBytes: files.reduce((a, b) => a + b.size, 0) };
  }
  // Generate plain text. The page never runs Python or contacts the Hub.
  // Require the exact pinned public table. No directory or user input enters a command.
  function snippet(data, ids) {
    if (!ids.length) L.fail("selection");
    const result = expand(data),
      rows = new Map(result.rows.map((q) => [q.id, q])),
      parts = new Map(result.files.map((f) => [L.key(f.c, f.f), f]));
    const bundle = L.selection(ids, rows, parts);
    if (bundle.files.length > 6 || ids.length > 64) L.fail("size");
    const group = new Map(bundle.files.map((f) => [f.f, []]));
    for (const id of ids) {
      const x = rows.get(id).runs[0];
      group.get(x.f).push([x.id, x.start, x.n, x.global]);
    }
    const jobs = bundle.files
      .map(
        (f) =>
          "    (" +
          JSON.stringify(L.path(f.c, f.f)) +
          ",\n     " +
          JSON.stringify(f.hash) +
          ",\n     " +
          JSON.stringify(group.get(f.f)) +
          "),",
      )
      .join("\n");
    return [
      "# Pinned public conversion. Running this contacts the Hub and caches entire frame files.",
      data.sha === pin ? "# These files include images." : "# These files exclude separate videos.",
      "# " +
        bundle.files.length +
        " file(s), " +
        bundle.bytes +
        " bytes if uncached. No upload or in-place edit.",
      "# Requires huggingface_hub and pyarrow. Rows and IDs start at zero.",
      "from hashlib import sha256",
      "from huggingface_hub import hf_hub_download",
      "import pyarrow.parquet as pq",
      "",
      "revision = " + JSON.stringify(data.sha),
      "# (path, full SHA-256, [[episode, start, length, first global index], ...])",
      "jobs = [",
      jobs,
      "]",
      "for name, expected, spans in jobs:",
      "    path = hf_hub_download(" + JSON.stringify(target(data.sha).name) + ", filename=name,",
      '                           repo_type="dataset", revision=revision, token=False)',
      "    digest = sha256()",
      '    with open(path, "rb") as source:',
      '        for block in iter(lambda: source.read(1024 * 1024), b""):',
      "            digest.update(block)",
      "    if digest.hexdigest() != expected:",
      '        raise ValueError("File checksum mismatch")',
      '    table = pq.ParquetFile(path).read(columns=["index", "episode_index", "frame_index"])',
      '    ids = table["episode_index"].to_pylist()',
      "    for episode, start, length, first in spans:",
      "        rows = table.slice(start, length)",
      '        if (ids.count(episode) != length or rows["episode_index"].to_pylist() != [episode] * length',
      '                or rows["index"].to_pylist() != list(range(first, first + length))',
      '                or rows["frame_index"].to_pylist() != list(range(length))):',
      '            raise ValueError("Episode rows disagree")',
      "        print(episode, name, start, start + length, len(rows))",
      "        # Read other columns only if needed, for example:",
      '        # actions = pq.ParquetFile(path).read(columns=["action"]).slice(start, length)',
      "",
    ].join("\n");
  }
  function comparePaths(ids, items, parts) {
    const expected = new Set(),
      actual = new Set();
    let single = 0,
      union = 0;
    for (const id of ids) {
      const r = items.get(id);
      if (!r?.expected || r.runs.length !== 1 || !["same", "different"].includes(r.status))
        L.fail("example");
      expected.add(L.key(r.expected.c, r.expected.f));
      actual.add(L.key(r.runs[0].c, r.runs[0].f));
      single += Number(r.status === "same");
    }
    for (const id of ids) {
      const x = items.get(id).runs[0];
      if (expected.has(L.key(x.c, x.f))) union++;
    }
    const bytes = (arr) => [...arr].reduce((a, k) => a + parts.get(k).size, 0);
    return {
      single,
      union,
      observed: ids.length,
      listed: expected.size,
      actual: actual.size,
      listedBytes: bytes(expected),
      actualBytes: bytes(actual),
    };
  }
  return Object.freeze({ comparePaths, variant, target, pin, repo, origin, fileUrl, expand, snippet });
})();
if (typeof module !== "undefined" && module.exports) module.exports = PublicLocations;
