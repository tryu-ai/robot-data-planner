// SPDX-License-Identifier: Apache-2.0
"use strict";
// An explicit click sends only the requested public dataset IDs to Hugging Face.
// This path has no local file, report, authentication parameter or configurable host.
const PublicInfo = (() => {
  const rev = /^[a-f0-9]{40}$/;
  const part = /^[a-zA-Z0-9_][a-zA-Z0-9._-]{0,95}$/;
  function fail(code) {
    const e = new Error(code);
    e.code = code;
    throw e;
  }
  function parse(input) {
    if (typeof input !== "string" || !input.trim() || input.length > 4096) fail("id");
    const entries = input.trim().split(/[\s,，]+/);
    if (entries.length > 12) fail("many");
    const seen = new Set();
    return entries.map((s) => {
      const target = s.replace(/^https:\/\/huggingface\.co\/datasets\//, "").replace(/\/$/, "");
      const m = target.match(/^([^/@]+)\/([^/@]+)(?:@([a-f0-9]{40}))?$/);
      if (
        !m ||
        [m[1], m[2]].some((v) => /^hf_[a-z0-9]{16,}$/i.test(v)) ||
        ![m[1], m[2]].every(
          (v) =>
            part.test(v) &&
            !v.includes("..") &&
            !v.includes("--") &&
            !v.endsWith(".") &&
            !v.endsWith("-") &&
            !v.endsWith(".git"),
        )
      )
        fail("id");
      const repo = m[1] + "/" + m[2],
        version = m[3] || "main",
        token = repo + "@" + version;
      if (seen.has(token)) fail("repeat");
      seen.add(token);
      return {
        repo,
        version,
        url: "https://huggingface.co/datasets/" + repo + "/raw/" + version + "/meta/info.json",
      };
    });
  }
  async function get(key, scope, load, api) {
    const [v] = parse(key);
    if (scope.aborted) fail("cancel");
    const abort = new AbortController();
    const close = () => abort.abort();
    scope.addEventListener("abort", close, { once: true });
    const timeout = setTimeout(close, 16000);
    try {
      const res = await load(v.url, {
        method: "GET",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        mode: "cors",
        redirect: "error",
        signal: abort.signal,
      });
      if (!res.ok)
        fail(res.status === 429 ? "rate" : [401, 403, 404].includes(res.status) ? "missing" : "load");
      if (res.redirected || res.url !== v.url || !res.body) fail("load");
      if (Number(res.headers.get("content-length")) > api.MAX) fail("size");
      const verified = res.headers.get("x-repo-commit");
      if (verified && (!rev.test(verified) || (v.version !== "main" && verified !== v.version)))
        fail("commit");
      const stream = res.body.getReader(),
        buf = new Uint8Array(api.MAX);
      let pos = 0;
      for (;;) {
        const r = await stream.read();
        if (r.done) break;
        if (pos + r.value.length > api.MAX) {
          abort.abort();
          fail("size");
        }
        buf.set(r.value, pos);
        pos += r.value.length;
      }
      if (scope.aborted) fail("cancel");
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buf.subarray(0, pos));
      } catch {
        fail("json");
      }
      return { label: v.repo, commit: verified || v.version, bytes: pos, data: api.candidate(text) };
    } finally {
      clearTimeout(timeout);
      scope.removeEventListener("abort", close);
    }
  }
  return { parse, get };
})();
if (typeof module !== "undefined" && module.exports) module.exports = PublicInfo;
