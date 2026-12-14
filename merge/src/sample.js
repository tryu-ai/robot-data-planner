// SPDX-License-Identifier: Apache-2.0
"use strict";
// Invented, minimal examples for comparing headers. No datasets included.
function examples() {
  const vector = (names) => ({ dtype: "float32", shape: [6], names });
  const names = ["base", "shoulder", "elbow", "pitch", "roll", "gripper"];
  const video = () => ({
    dtype: "video",
    shape: [480, 640, 3],
    names: ["height", "width", "channels"],
    info: {
      "video.height": 480,
      "video.width": 640,
      "video.fps": 30,
      "video.channels": 3,
      "video.codec": "av1",
      "video.pix_fmt": "yuv420p",
      "video.crf": 24,
      "video.g": 2,
      is_depth_map: false,
    },
  });
  function make(n) {
    const features = {
      action: vector([...names]),
      "observation.state": vector([...names]),
      "observation.images.front": video(),
      "observation.images.wrist": video(),
    };
    for (const key of ["timestamp", "frame_index", "episode_index", "index", "task_index"])
      features[key] = { dtype: key === "timestamp" ? "float32" : "int64", shape: [1], names: null };
    return {
      codebase_version: "v3.0",
      robot_type: "demo_arm",
      fps: 30,
      total_episodes: n,
      total_frames: n * 300,
      features,
    };
  }
  const a = make(80),
    b = make(60),
    c = make(40),
    d = make(25);
  b.features["observation.images.wrist"].info["video.crf"] = 29;
  c.features.action.names.splice(2, 2, "pitch", "elbow");
  d.features["observation.images.hand"] = d.features["observation.images.wrist"];
  delete d.features["observation.images.wrist"];
  return [a, b, c, d];
}
if (typeof module !== "undefined" && module.exports) module.exports = examples;
