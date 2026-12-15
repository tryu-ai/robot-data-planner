# When do frame counts stop being enough?

Local plan saved on 2026-12-15 before reading the frame table or episode annotations. No external registration or timestamp. We already know the publisher reports about 96% coverage for at least one hand. The [data card](https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/blob/33ab9703587b8575290472b21429f6e4f54284bf/README.md), QC summary and header are public. These motivated the question. The header describes 10,827 frames across 106 steps at 15 Hz. This is a small selected sample from six source clips, not 106 independent jobs.

## Fixed primary comparison

Use all episodes in the sole LeRobot frame table at that revision. Check the frame rate, episode lengths, consecutive indices, two-element 0/1 flags and reading order. Stop if they disagree. A frame counts if either element of `observation.hands.valid` equals one. The hand may switch from frame to frame. We are testing continuity of stored flags only. There is no judgment of visible hands, human quality, the correctness of coordinates or whether any particular training code needs them.

At 15 Hz take every possible **30-frame start** within each step, including the last start that fits. Do not cross step boundaries or pad. Count a start if every one of those 30 frames counts. Pool numerators and denominators across steps before calculating rates. Use frame-time convention (30 consecutive frame slots at 15 Hz cover 2 s). Compare the frame fraction with this start fraction. They have different units. Also compare with the range possible if flags could be rearranged within each step, holding per-step counts fixed.

## Other quantities to report regardless of direction

- Repeat with 1, 15, 45 and 60 frames. Distinguish a hand that is observed throughout from either hand at each frame, both hands at every frame and a specific side. A frame marked valid can include filled joints. Requiring all joint flags to mean triangulated is a separate sensitivity test.
- Count steps too short, steps long enough with no qualifying start, starts, maximum whole non-overlapping clips, and longest clean run. Rejected windows can overlap. Never convert the number of starts into hours. Compare with a fixed grid anchored at frame 0 as a separate policy.
- For the primary rule compare fixed per-step counts with every ordering equally likely and with mathematically possible minima and maxima. Report all six source groups if the episode map permits this without inference. Test leaving out one group at a time. Do not present significance tests for these convenience samples.
- A wipeout counterexample should show a step with flags and the position of the longest run. Identify the largest loss in starts among eligible steps as an illustration, explicitly chosen after the comparison. Do not substitute it for the pooled estimate.

## Decision

Invest in a reusable checker if the two primary percentages differ by at least five points or retained starts can differ by at least 10 percentage points across feasible orderings and there is at least one real step with both qualifying and disqualified starts. Otherwise document the null result and leave the idea on file. These are engineering choices. They do not establish customer demand, revenue, training gain or any contractual obligation.

If built, an independent implementation must enumerate starts directly and verify disjoint choices by dynamic programming on short sequences. A synthetic demonstration should show a fixed count, two arrangements and the consequences of moving one gap. No footage, personal records or production uploads. Any extra dataset or rule is exploratory.
