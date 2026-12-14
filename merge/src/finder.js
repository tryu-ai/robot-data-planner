// SPDX-License-Identifier: Apache-2.0
// Public metadata discovery. No connection, storage or local-file operations.
// All calculated digests are used only to compare with a frozen local table.
"use strict";
const HeaderFinder = (() => {
  const camera = (k) => k === "observation.image" || k.startsWith("observation.images.");
  function cut(m) {
    if (!m.supported || m.issues.length) return null;
    const [fps, robot, fields] = JSON.parse(m.signature);
    const cameras = Object.keys(fields).filter(camera).sort();
    const bodies = cameras.map((k) => JSON.stringify(fields[k])).sort();
    const rest = Object.fromEntries(Object.entries(fields).filter(([k]) => !camera(k)));
    return {
      robot,
      fps,
      cameras,
      action: JSON.stringify([robot, fps, fields.action.shape, fields.action.names]),
      // Erasing camera names is a deliberately lossy diagnostic. Even an exact
      // metadata hit never establishes view, calibration or physical semantics.
      blind: bodies.length ? JSON.stringify([robot, fps, rest, bodies]) : null,
      signature: m.signature,
    };
  }
  async function hash(bytes) {
    if (!globalThis.crypto?.subtle) throw Error("digest");
    const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
    const result = await globalThis.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(result), (c) => c.toString(16).padStart(2, "0")).join("");
  }
  async function identify(m, bytes = null) {
    const core = cut(m);
    if (!core) return null;
    const [action, blind, signature, original] = await Promise.all([
      hash(core.action),
      core.blind ? hash(core.blind) : null,
      hash(core.signature),
      bytes ? hash(bytes) : null,
    ]);
    return {
      robot: core.robot,
      fps: core.fps,
      cameras: core.cameras,
      action,
      blind,
      signature,
      original,
    };
  }
  function lookup(db, probe) {
    if (!probe) return null;
    const exact = [],
      possible = [],
      sameBytes = [];
    let base = 0,
      robot = 0,
      action = 0;
    for (const row of db) {
      if (row.id && row.id === probe.id) continue;
      base++;
      if (row.robot !== probe.robot) continue;
      robot++;
      if (row.action !== probe.action) continue;
      action++;
      if (row.signature === probe.signature) {
        if (row.original && row.original === probe.original) sameBytes.push(row);
        else exact.push(row);
      } else if (probe.blind && row.blind === probe.blind) {
        possible.push(row);
      }
    }
    return { base, robot, action, exact, possible, sameBytes };
  }
  function pinned(item) {
    link(item);
    return item.repo + "@" + item.rev;
  }
  function link(item) {
    if (
      typeof item.repo !== "string" ||
      typeof item.rev !== "string" ||
      !/^[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(item.repo) ||
      item.repo.includes("..") ||
      !/^[0-9a-f]{40}$/.test(item.rev)
    )
      throw Error("id");
    return "https://huggingface.co/datasets/" + item.repo + "/tree/" + item.rev;
  }
  function shortlist(found) {
    if (!found || !found.exact.length) return "";
    return found.exact.map(pinned).join("\n") + "\n";
  }
  return { cut, hash, identify, lookup, pinned, link, shortlist };
})();
if (typeof module !== "undefined" && module.exports) module.exports = HeaderFinder;
