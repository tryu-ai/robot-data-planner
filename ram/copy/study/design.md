# The price of holding a slice

Recorded before measuring the new, synthetic workloads on 16 December 2026. A local checksum is included for comparison only. The queue replay and the independent 400-step result were already known.

## Questions

When does making an extra copy reduce memory, and when does it increase it? Can the same decision about data sharing change just by splitting one save into multiple files?

## In-memory cases

Use RGB byte arrays and three policies. Keep a slice, request contiguous layout, or copy each occurrence at insertion. Case A holds one frame from each of 12 batches of 192 frames at 128 × 192. In case B the next frame of every batch remains live in a separate list. In case C 12 sequences of 64 frames at 48 × 64 yield all 57 eight-frame windows at stride one. No parent variable remains after population other than the references held by the chosen objects.

In fresh CPU processes, use NumPy and the public FrameHold probe. Record logical, backing, shared and combined storage. Record resident-set bytes at baseline and after collection when supported and peak process memory separately. Touch every parent byte before slicing. Digest every retained item in sequence, including the comparison list. Keep the outputs identical. Use three process repetitions per combination and rotate the policy order. Storage for the two groups together is the primary quantity. Report all resident observations separately. Allocators and transient memory can move in either direction. Do not interpret resident samples as global peaks or sum them across processes.

## Separate files

Use PyTorch in its default zip format. Keep the same float32 values and logical order. Each row has width 1,024. Select one of 128 rows, all 128 rows independently, or every length-eight window in a sequence of 64. Compare one save per item, groups of eight items and a single save containing all items. Compare views, contiguous layout requests and independent dense clones. Save tuples via BytesIO. Read the numeric data members in each zip directory to sum tensor payload and count the entire archive length separately. Round-trip only our own in-memory output with weights_only enabled. Verify shape, dtype, order and bitwise identity. Verify the storage predictions for every file.

Run the export matrix on three local PyTorch installations. Compare with a direct .npy export of one row. Test edge conditions separately. If any supported case disagrees with the preflight, retain the discrepancy, narrow the supported scope or correct the probe before recommending it.

## Boundaries

No claim of general prevalence or return on investment. These tests use artificial inputs to demonstrate a mechanism. They cannot validate an external peak, a customer workload, time savings, or suitability of changing aliasing in a program.
