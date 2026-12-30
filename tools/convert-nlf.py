#!/usr/bin/env python3
"""Make `.cache/nlf/nlf-s.onnx`, the file the page's NLF tracker runs, from the published NLF-S model.

NLF (Neural Localizer Fields; Sárándi and Pons-Moll, NeurIPS 2024; github.com/isarandi/nlf) finds any
point of the body it is asked for, in 3D, from a square crop of a person. Its code is MIT; its models are
released "for noncommercial research use", so neither the download nor what this script makes belongs in
the repository or on the published page. This is for a local build only.

The published file is TorchScript in half precision with a person detector and a body-model fitter around
the pose network. This script takes the pose network out, turns it to full precision, asks it for the 133
points RTMW3D gives (see src/rtmw.js) and writes the answer the way that export does:

    input   `image`      1×3×256×256, red-green-blue, 0–255
    output  `keypoints`  1×133×3: x and y in crop pixels, depth in metres about the middle of the hips
            `scores`     1×133, 1 for sure and towards 0 for unsure (0 for the points not asked for)

It needs PyTorch and torchvision (2.6 was used; newer ones no longer load TorchScript the same way):

    uv venv --python 3.12 /tmp/nlf && uv pip install --python /tmp/nlf/bin/python torch==2.6.0 torchvision==0.21.0
    curl -L -o .cache/nlf/nlf_s_multi_0.2.2.torchscript \\
        https://github.com/isarandi/nlf/releases/download/v0.2.2/nlf_s_multi_0.2.2.torchscript
    /tmp/nlf/bin/python tools/convert-nlf.py
"""
import sys
from pathlib import Path

import torch
import torchvision  # noqa: F401  (the file's detector names an operator that only exists once this is loaded)

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / '.cache' / 'nlf' / 'nlf_s_multi_0.2.2.torchscript'
TARGET = ROOT / '.cache' / 'nlf' / 'nlf-s.onnx'
SIDE = 256

# SMPL-X joints: 0 pelvis, 1/2 hips, 4/5 knees, 7/8 ankles, 10/11 feet, 15 head, 16/17 shoulders, 18/19
# elbows, 20/21 wrists, 23/24 eyes, then three joints a finger: left hand from 25, right hand from 40, in
# the order index, middle, little, ring, thumb. Left is the person's left, which is +x in the template.
FINGERS = {'index': 0, 'middle': 3, 'little': 6, 'ring': 9, 'thumb': 12}


def rigid(a, b):
    """The rotation and shift that take points `a` onto points `b` as nearly as a rigid move can."""
    ca, cb = a.mean(0), b.mean(0)
    u, _, vt = torch.linalg.svd((a - ca).T @ (b - cb))
    d = torch.sign(torch.det(vt.T @ u.T))
    r = vt.T @ torch.diag(torch.tensor([1.0, 1.0, float(d)])) @ u.T
    return lambda p: (p - ca) @ r.T + cb


def canonical_points(model):
    """Where the 133 points are in the space NLF is asked in, and which of them are really asked for."""
    body = model.body_models.smplx
    fitter = model.fitters.smplx
    template, joints, skin = body.v_template, body.J_template, body.weights
    count = fitter.body_model.num_vertices
    asked = model.cano_all['smplx']  # the fitter's 1024 vertices, then the 55 joints, in NLF's own pose
    cano_vertices, cano_joints = asked[:count], asked[count:]
    subset = torch.cdist(fitter.body_model.v_template, template).argmin(1)
    owner = skin.argmax(1)  # the joint each template vertex moves with most

    # NLF's pose is not the template's, so a place on the template's surface is carried over with the part
    # of the body it belongs to: the rigid move that takes that part's known vertices from one to the other.
    def carry(joint_ids):
        mine = torch.isin(owner[subset], torch.tensor(joint_ids))
        return rigid(template[subset][mine], cano_vertices[mine])

    head = carry([15, 22, 23, 24])
    part = lambda ids: template[torch.isin(owner, torch.tensor(ids))]
    skull = part([15, 22, 23, 24])
    nose = skull[skull[:, 2].argmax()]
    ears = [skull[skull[:, 0].argmax()], skull[skull[:, 0].argmin()]]  # left, right
    eyes = [joints[23], joints[24]]
    side = torch.tensor([0.012, 0.0, 0.0])  # from the middle of an eye to its corner
    mouth = [nose + torch.tensor([sign * 0.025, -0.04, -0.025]) for sign in (1, -1)]

    points = torch.zeros(133, 3)
    use = torch.zeros(133)

    def put(i, where):
        points[i] = where
        use[i] = 1

    put(0, head(nose))
    for k in range(2):
        put(1 + k, head(eyes[k]))
        put(3 + k, head(ears[k]))
    for k, joint in enumerate([16, 17, 18, 19, 20, 21, 1, 2, 4, 5, 7, 8]):  # shoulders to ankles
        put(5 + k, cano_joints[joint])
    # Feet: big toe, little toe, heel; left then right
    for k, (ankle, toes) in enumerate([(7, 10), (8, 11)]):
        foot = carry([ankle, toes])
        front = part([toes])
        sign = 1 if k == 0 else -1
        big = front[front[:, 2].argmax()]
        far = front[front[:, 2] > front[:, 2].max() - 0.04]
        little = far[(far[:, 0] * sign).argmax()]
        back = part([ankle])
        heel = back[(back[:, 2] + back[:, 1]).argmin()]
        for n, where in enumerate([big, little, heel]):
            put(17 + k * 3 + n, foot(where))
    # The face's 68 points are not asked for, apart from the six the pose landmarks are made from
    for at, where in [(42, eyes[0] - side), (45, eyes[0] + side), (39, eyes[1] + side), (36, eyes[1] - side), (54, mouth[0]), (48, mouth[1])]:
        put(23 + at, head(where))
    # Hands, as MediaPipe orders them: wrist, then thumb, index, middle, ring, little, four points each.
    # A finger's end is not a joint: it is put past the last joint, in line with the bone before it, as
    # far as the template's fingertip is from that joint.
    for k, (first, wrist, base) in enumerate([(91, 20, 25), (112, 21, 40)]):
        put(first, cano_joints[wrist])
        for f, name in enumerate(['thumb', 'index', 'middle', 'ring', 'little']):
            a, b, c = (base + FINGERS[name] + n for n in range(3))
            flesh = part([c])
            reach = (flesh - joints[c]).norm(dim=1).max()
            along = cano_joints[c] - cano_joints[b]
            tip = cano_joints[c] + along / along.norm() * reach
            for n, where in enumerate([cano_joints[a], cano_joints[b], cano_joints[c], tip]):
                put(first + 1 + f * 4 + n, where)
    for i in range(133):
        if not use[i]:
            points[i] = points[0]
    return points, use


class Tracker(torch.nn.Module):
    """The pose network with the points asked for built in, and its answer decoded as the published code
    decodes it (`main` checks the two agree). Written out here rather than called, because the published
    decoding does not go through the ONNX exporter."""

    def __init__(self, crop_model, points, use):
        super().__init__()
        head = crop_model.heatmap_head
        self.backbone = crop_model.backbone
        self.layer = head.layer
        self.depth: int = head.depth
        self.stride: int = head.stride_test
        self.box: float = head.box_size_m
        self.size: int = SIDE
        # what to look for, for each point: a 1×1 convolution over the network's features
        weights, bias = head.transpose_weights(head.weight_field(points), head.backbone_link_dim, torch.float32)
        self.register_buffer('weights', weights.flatten(0, 1)[:, :, None, None].contiguous())
        self.register_buffer('bias', bias.reshape(-1).contiguous())
        self.register_buffer('use', use)
        self.register_buffer('steps', torch.linspace(0.0, 1.0, SIDE // head.stride_test))
        self.register_buffer('deep_steps', torch.linspace(0.0, 1.0, head.depth))

    def forward(self, image: torch.Tensor):
        count, deep, side = 133, self.depth, self.size // self.stride
        maps = torch.conv2d(self.layer(self.backbone(image / 255.0)), self.weights, self.bias)
        maps = maps.reshape(1, count, deep + 2, side, side)
        # channel 0: how unsure, place by place; 1: where across and down, in metres; the rest: where in
        # the crop and how deep, as a heat map
        steps, deep_steps = self.steps, self.deep_steps
        plane = torch.softmax(maps[:, :, 1].reshape(1, count, side * side), 2).reshape(1, count, side, side)
        metric_x = (plane.sum(2) * steps).sum(2)
        metric_y = (plane.sum(3) * steps).sum(2)
        heat = torch.softmax(maps[:, :, 2:].reshape(1, count, deep * side * side), 2).reshape(1, count, deep, side, side)
        flat = heat.sum(2)
        x = (flat.sum(2) * steps).sum(2)
        y = (flat.sum(3) * steps).sum(2)
        z = (heat.sum(4).sum(3) * deep_steps).sum(2)
        unsure = torch.nn.functional.softplus((maps[:, :, 0] * flat).sum(3).sum(2)) + 0.001
        # a heat map cell stands for the middle of a `stride`-pixel square
        last = float(((self.size - 1) // self.stride) * self.stride)
        half = float(self.stride // 2)
        pixels = torch.stack([x * last + half, y * last + half], 2)
        metric = torch.stack([(metric_x * last + half) * self.box / self.size, (metric_y * last + half) * self.box / self.size, z * self.box], 2)
        hips = (metric[:, 11, 2] + metric[:, 12, 2]) / 2
        keypoints = torch.cat([pixels, (metric[:, :, 2] - hips[:, None])[:, :, None]], 2)
        # The model's own doubt is about 0.03 for a point it sees and 0.1 or more for one it does not
        scores = self.use / (1 + (unsure / 0.06) ** 2)
        return keypoints, scores, metric, unsure


def main():
    if not SOURCE.is_file():
        sys.exit(f'{SOURCE} is not there; see the top of this file for where it comes from')
    model = torch.jit.load(str(SOURCE), map_location='cpu').eval()
    points, use = canonical_points(model)
    crop_model = model.crop_model.float()
    tracker = Tracker(crop_model, points, use).eval()
    picture = torch.rand(1, 3, SIDE, SIDE) * 255
    with torch.inference_mode():
        keypoints, scores, metric, unsure = tracker(picture)
        theirs = crop_model.heatmap_head.predict_same_canonicals(crop_model.backbone(picture / 255.0), points)
    off = [float((a - b).abs().max()) for a, b in zip((keypoints[:, :, :2], metric, unsure), theirs)]
    print(f'points asked for: {int(use.sum())} | against the published decoding: {off[0]:.4f} px, {off[1] * 1000:.3f} mm, {off[2]:.5f} doubt')
    if off[0] > 0.05 or off[1] > 0.0005 or off[2] > 0.0005:
        sys.exit('the decoding here does not agree with the published one')

    class Export(torch.nn.Module):
        def __init__(self, inner):
            super().__init__()
            self.inner = inner

        def forward(self, image: torch.Tensor):
            keypoints, scores, _, _ = self.inner(image)
            return keypoints, scores

    try:
        import onnx  # noqa: F401
    except ImportError:
        # The exporter's last step only looks for functions written in onnxscript, of which there are
        # none here, and it wants the `onnx` package for that. Without the package the step is skipped.
        from torch.onnx._internal import onnx_proto_utils
        onnx_proto_utils._add_onnxscript_fn = lambda proto, custom_opsets: proto
    torch.onnx.export(torch.jit.script(Export(tracker)), (picture,), str(TARGET), input_names=['image'], output_names=['keypoints', 'scores'], opset_version=17, do_constant_folding=True, dynamo=False)
    print(f'wrote {TARGET} ({TARGET.stat().st_size / 1e6:.0f} MB)')


if __name__ == '__main__':
    main()
