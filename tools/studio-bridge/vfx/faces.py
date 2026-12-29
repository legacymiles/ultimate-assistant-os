# ---------------------------------------------------------------------------
# Where the faces are, and how big. Nothing else: this finds a face, it does not
# know whose it is and keeps nothing about it. Used to tell a close-up from a
# wide shot. S3FD (Zhang et al. 2017), weights already in this PC's torch cache.
# ---------------------------------------------------------------------------
import os

import cv2
import numpy as np

from core import card_free

WEIGHTS = os.path.join(os.path.expanduser("~"), ".cache", "torch", "hub", "checkpoints", "s3fd-619a316812.pth")
_net = None


def ready():
    return os.path.exists(WEIGHTS)


def _build():
    import torch
    import torch.nn as nn
    import torch.nn.functional as F

    class S3FD(nn.Module):
        def __init__(self):
            super().__init__()
            last = 3
            for b, n, c in ((1, 2, 64), (2, 2, 128), (3, 3, 256), (4, 3, 512), (5, 3, 512)):
                for i in range(1, n + 1):
                    setattr(self, f"conv{b}_{i}", nn.Conv2d(last, c, 3, 1, 1))
                    last = c
            self.fc6, self.fc7 = nn.Conv2d(512, 1024, 3, 1, 3), nn.Conv2d(1024, 1024, 1)
            self.conv6_1, self.conv6_2 = nn.Conv2d(1024, 256, 1), nn.Conv2d(256, 512, 3, 2, 1)
            self.conv7_1, self.conv7_2 = nn.Conv2d(512, 128, 1), nn.Conv2d(128, 256, 3, 2, 1)
            for name, c in (("conv3_3_norm", 256), ("conv4_3_norm", 512), ("conv5_3_norm", 512)):
                m = nn.Module()
                m.weight = nn.Parameter(torch.ones(c))
                setattr(self, name, m)
            for name, c, k in (("conv3_3_norm", 256, 4), ("conv4_3_norm", 512, 2), ("conv5_3_norm", 512, 2), ("fc7", 1024, 2), ("conv6_2", 512, 2), ("conv7_2", 256, 2)):
                setattr(self, f"{name}_mbox_conf", nn.Conv2d(c, k, 3, 1, 1))
                setattr(self, f"{name}_mbox_loc", nn.Conv2d(c, 4, 3, 1, 1))

        def forward(self, h):
            feats = []
            for b, n in ((1, 2), (2, 2), (3, 3), (4, 3), (5, 3)):
                for i in range(1, n + 1):
                    h = F.relu(getattr(self, f"conv{b}_{i}")(h))
                if b >= 3:
                    w = getattr(self, f"conv{b}_3_norm").weight
                    feats.append(h / (h.pow(2).sum(1, keepdim=True).sqrt() + 1e-10) * w.view(1, -1, 1, 1))
                h = F.max_pool2d(h, 2, 2)
            h = F.relu(self.fc7(F.relu(self.fc6(h))))
            feats.append(h)
            h = F.relu(self.conv6_2(F.relu(self.conv6_1(h))))
            feats.append(h)
            feats.append(F.relu(self.conv7_2(F.relu(self.conv7_1(h)))))
            out = []
            for name, f in zip(("conv3_3_norm", "conv4_3_norm", "conv5_3_norm", "fc7", "conv6_2", "conv7_2"), feats):
                c, l = getattr(self, f"{name}_mbox_conf")(f), getattr(self, f"{name}_mbox_loc")(f)
                if c.shape[1] == 4:
                    c = torch.cat([c[:, :3].max(1, keepdim=True)[0], c[:, 3:]], 1)
                out.append((F.softmax(c, 1)[:, 1], l))
            return out

    net = S3FD()
    net.load_state_dict(torch.load(WEIGHTS, map_location="cpu", weights_only=True))
    dev = "cuda" if card_free(700) and torch.cuda.is_available() else "cpu"
    try:
        return net.eval().to(dev), dev
    except RuntimeError:  # the card is busy with somebody else's picture
        return net.eval().to("cpu"), "cpu"


def find(frame, conf=0.6, side=480):
    """[(x, y, w, h, sure)] in shares of the frame, biggest first."""
    global _net
    import torch

    if _net is None:
        _net = _build()
    net, dev = _net
    H, W = frame.shape[:2]
    k = side / max(H, W)
    im = cv2.resize(frame, (int(W * k), int(H * k)), interpolation=cv2.INTER_AREA).astype(np.float32) - np.array([104, 117, 123], np.float32)
    h, w = im.shape[:2]
    with torch.no_grad():
        out = net(torch.from_numpy(im.transpose(2, 0, 1)[None]).to(dev))
    boxes, scores = [], []
    for (p, l), s in zip(out, (4, 8, 16, 32, 64, 128)):
        p, l = p[0].cpu().numpy(), l[0].cpu().numpy()
        for y, x in zip(*np.where(p > conf)):
            a = s * 4
            cx, cy = s / 2 + x * s + l[0, y, x] * 0.1 * a, s / 2 + y * s + l[1, y, x] * 0.1 * a
            bw, bh = a * np.exp(l[2, y, x] * 0.2), a * np.exp(l[3, y, x] * 0.2)
            boxes.append([float(cx - bw / 2), float(cy - bh / 2), float(bw), float(bh)])
            scores.append(float(p[y, x]))
    if not boxes:
        return []
    keep = np.array(cv2.dnn.NMSBoxes(boxes, scores, conf, 0.3)).ravel()
    got = [(boxes[i][0] / w, boxes[i][1] / h, boxes[i][2] / w, boxes[i][3] / h, scores[i]) for i in keep]
    return sorted(got, key=lambda b: -b[2] * b[3])
