# One episode number, two runs

[Check your split](../README.md) · [复现说明](README.zh.md) · [Reproduction commands](reproduce.md)

Train on 52973. A reader that opens file 047 finds **255 frames**. With file 086 in the same directory, it finds another **632 frames** with the same ID, starting again at frame zero. Where else do those 632 frames appear? In the indexed validation episode **53014**. Every joint position and action matches. In this pair the task index differs.

### What reaches a batch

For [this snapshot](https://huggingface.co/datasets/lerobot/droid_1.0.1/tree/71da9dcba338f53889907ac5762a2ebc6c2e55ff), a file count discrepancy was already known. [Discussion 9](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/9) describes the extra files and the [reader's directory scan](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/io_utils.py#L64-L86). [Discussion 12](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/12) separately lists 96 candidate pairs in the indexed files. Our independent motion check recovers the same 96 pairs. Here we measure the **increment** when a training reader also opens the 70 unreferenced files.

We picked three known matches near the start, middle and end of the extra range. We passed disjoint ID lists to LeRobotDataset 0.7.1, then used PyTorch DataLoader with no custom sampler, shuffle or time window, one process and batches of 64. We kept the seven numeric columns, original row order and episode ranges, replacing task names with placeholders. We excluded videos and all other fields. [Batch counts](batches.json) · [Implementation](batches.py)

|Files present|Training rows|Training batches|Indexed validation runs reproduced by training|
|---|---:|---:|---:|
|000–085|640|10|0 of 3|
|000–155|2,210|35|3 of 3|

With all files present, validation also reads extra rows. We compare against the same three original validation runs in both cases. Those runs stayed byte-identical across the seven fields. This is a local, reduced-schema loader experiment. No policy was trained.

### What the 70 files contain

The [episode index](result.json) references 86 files, 95,658 episodes and 27,630,375 rows. The other files add 42,644 runs and 12,365,088 rows. A first pass found the same offset on 37,969 moving, uniquely paired gripper traces. We then checked two other fields, each with seven values per frame.

For every extra ID `e` from 52973 to 95616 inclusive, indexed ID `e + 41` has the same length, joint positions and original actions. Adjacent offsets 40 and 42 produced zero complete matches among eligible IDs. The [motion check](motion.json) used little-endian float32 after checking that the wider values round-tripped exactly. Of the 42,644 matches, 42,555 have a unique motion key on both sides.

We [compared all 12,365,088 aligned rows directly](context.json), including the sign of zero. Timestamps also agree. The global row indices differ by 11,724. Only **20,021** runs retain identical task IDs. The snapshot's [49,630-entry vocabulary](task.json) has one distinct string per ID. Different strings may still mean the same thing. We cannot infer what dictionary was used when the extra files were created.

### How many validation episodes have a counterpart in training?

For each split, hold the indexed validation set fixed. First count IDs whose two sequences occur in indexed training rows. Then count only newly covered IDs when training can see all files. One held-out ID counts at most once. The last column below repeats that calculation with an additional requirement of equal task IDs.

|19,132 indexed validation episodes|Motion baseline|Extra motion matches|Extra matches requiring the same task too|
|---|---:|---:|---:|
|Random, seed 0|29|6,824|3,192|
|Last IDs|32|41|18|
|IDs divisible by 5|34|8,520|4,028|
|Median over seeds 0–99|30|6,820|3,200|

The two increment columns each use their own baseline. Random splits use the final 19,132 entries of `np.random.default_rng(seed).permutation(95658)`. The motion increment ranged from 6,697 to 6,915. The stricter increment ranged from 3,097 to 3,285. A [separate SQL count](crosscheck.json) on the same motion digests agrees for 100 random seeds, five residues and the tail split. The small lookup table reproduces both definitions for all 106 splits.

A loader that never reads the extra files cannot pick up these additional matches. The number of matching episodes depends on the file set, split and fields selected. A match says nothing by itself about camera frames, who collected the data, downstream accuracy or the right split for your experiment.
