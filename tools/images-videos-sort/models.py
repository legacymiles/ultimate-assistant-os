"""Put the face models where the app serves them, SFace cut in two, and write manifest.json.

Usage: python -I models.py <folder with the two OpenCV Zoo files> <public/images-videos/models>
Sources: github.com/opencv/opencv_zoo  models/face_detection_yunet (MIT), models/face_recognition_sface (Apache 2.0).
Run after split-clip.py, which writes clip-image.onnx into the same folder.
"""
import hashlib, json, os, shutil, sys

src, out = sys.argv[1], sys.argv[2]
sha = lambda b: hashlib.sha256(b).hexdigest()
read = lambda p: open(p, "rb").read()

shutil.copyfile(os.path.join(src, "face_detection_yunet_2023mar.onnx"), os.path.join(out, "yunet.onnx"))
sface = read(os.path.join(src, "face_recognition_sface_2021dec.onnx"))
half = (len(sface) + 1) // 2
parts = ["sface.part1", "sface.part2"]
for i, name in enumerate(parts):
    open(os.path.join(out, name), "wb").write(sface[i * half:(i + 1) * half])

def entry(names, data):
    return {"parts": names, "bytes": len(data), "sha256": sha(data)}

manifest = {
    "version": 1,
    "clip": entry(["clip-image.onnx"], read(os.path.join(out, "clip-image.onnx"))),
    "yunet": entry(["yunet.onnx"], read(os.path.join(out, "yunet.onnx"))),
    "sface": entry(parts, sface),
}
json.dump(manifest, open(os.path.join(out, "manifest.json"), "w"), indent=1)
print(json.dumps(manifest))
