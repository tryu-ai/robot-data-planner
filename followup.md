# Exploratory order example

The 65,000 target was selected **after** seeing the original 63,422 joint maximum and the separate 65,102 and 70,402 maxima. The point of this example is to expose a purchasing decision that changes. It is not a held-out test, a reported commercial contract, evidence that these inputs are bad or a recommendation for a particular task. The cap choices and primary study are in [the original plan](plan.md).

For a fixed target T, limits are determined by T even if the present stock cannot fill it. A maximum flow under those limits gives F(T), the greatest existing stock that could contribute, capped at T when counting required units. At least max(0,T−F(T)) new individually eligible units are necessary.

For the proposed top-up, existing first-axis sources can supply new records in any combination on new second-axis days. No backdating. The target requires at least one slot per fresh day and enough combined first-axis capacity. Subject to these conditions, sort first-axis spare slots from one optimal allocation by capacity and consume as many as necessary on fresh dates, each capped at the second-axis limit. Fulfilling the deficit then attains the lower bound. A source on the cut of an optimal flow may be a poor choice. The tool explicitly tests an allocation to an already capped source rather than assuming every full row can never be rerouted.

Dates are abstract future buckets. We do not model weekends, equipment, daily throughput, setup times, price, redistributability, consent, QA yield, correlations between new records, or which supplier is actually available. A plan can require an implausible number of clips per day. The count is a floor under highly flexible assumptions. The zero-cap and insufficient-source cases require different terms or more origins. The proposed allocation need not minimize the number of sources used or financial cost.

The alternative monetary experiment should use an explicit price per eligible unit only if a user has a real comparable quote. No price, buyer or revenue inferred from this demonstration.
