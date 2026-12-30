"""Cut the image half out of the combined TinyCLIP ONNX file.

Usage: python -I split-clip.py <model_quantized.onnx> <out.onnx>
Source: onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX (MIT, weights by wkcn).
No onnx package needed: it walks the protobuf and keeps only what image_embeds depends on.
"""
import sys


def varint(b, i):
    n = s = 0
    while True:
        c = b[i]; i += 1
        n |= (c & 127) << s; s += 7
        if c < 128:
            return n, i


def enc(n):
    out = bytearray()
    while True:
        c = n & 127; n >>= 7
        out.append(c | (128 if n else 0))
        if not n:
            return bytes(out)


def fields(b):
    i = 0
    while i < len(b):
        start = i
        key, i = varint(b, i)
        num, wire = key >> 3, key & 7
        if wire == 0:
            val, i = varint(b, i)
        elif wire == 2:
            n, i = varint(b, i)
            val = b[i:i + n]; i += n
        elif wire == 5:
            val = b[i:i + 4]; i += 4
        else:
            val = b[i:i + 8]; i += 8
        yield num, val, b[start:i]


def name_of(msg, num):
    return next((bytes(v).decode() for n, v, _ in fields(msg) if n == num), "")


def main(src, dst):
    model = memoryview(open(src, "rb").read())
    out = bytearray()
    for num, val, raw in fields(model):
        if num != 7:
            out += raw
            continue
        graph = list(fields(val))
        nodes = [(v, raw) for n, v, raw in graph if n == 1]
        made = {}
        for idx, (v, _) in enumerate(nodes):
            for n, x, _r in fields(v):
                if n == 2:
                    made[bytes(x).decode()] = idx
        want, keep, used = ["image_embeds"], set(), set()
        while want:
            t = want.pop()
            used.add(t)
            i = made.get(t)
            if i is None or i in keep:
                continue
            keep.add(i)
            want += [bytes(x).decode() for n, x, _r in fields(nodes[i][0]) if n == 1]
        g, ni = bytearray(), -1
        for n, v, r in graph:
            if n == 1:
                ni += 1
                if ni in keep:
                    g += r
            elif n == 5:  # initializer (TensorProto.name = 8)
                if name_of(v, 8) in used:
                    g += r
            elif n in (11, 12):  # graph input / output (ValueInfoProto.name = 1)
                if name_of(v, 1) in ("pixel_values", "image_embeds"):
                    g += r
            elif n != 13:  # drop value_info, it names tensors that are gone
                g += r
        out += enc((7 << 3) | 2) + enc(len(g)) + g
    open(dst, "wb").write(out)
    print(f"{len(model)} -> {len(out)} bytes")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
