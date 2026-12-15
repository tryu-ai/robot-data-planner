import numpy as np
from framehold import measure

batch = np.zeros((192, 128, 192, 3), np.uint8)
with open("trace.csv", "w", newline="") as log:
    measure([batch[7]]).write(log, step=1)
    measure([batch[7]], [batch[8]]).write(log, step=2)
