# /// script
# dependencies = ["numpy", "soundfile"]
# ///
"""Join the per-line TTS takes (audio/lines/<scene>_<n>.wav) into audio/vo.wav and write
timeline.json: when each scene and each line starts/ends, so the film follows the voice."""
import json
import pathlib

import numpy as np
import soundfile as sf

A = pathlib.Path(__file__).parent
SR = 48000
START = 1.0            # first word at 1.0 s
GAP_LINE = 0.38        # pause between lines in a scene
GAP_SCENE = 1.05       # pause between scenes (lets the picture move)
TAIL = 2.2             # end card after the last word

script = json.loads((A / "script.json").read_text(encoding="utf-8"))


def load(path):
    x, sr = sf.read(path, dtype="float32")
    if x.ndim > 1:
        x = x.mean(axis=1)
    # resample 22.05k -> 48k (linear; speech only)
    n = int(round(len(x) * SR / sr))
    x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype("float32")
    # trim silence (-45 dBFS) with 30 ms margin
    env = np.abs(x) > 10 ** (-45 / 20)
    idx = np.flatnonzero(env)
    a, b = max(0, idx[0] - int(0.03 * SR)), min(len(x), idx[-1] + int(0.03 * SR))
    return x[a:b]


clips, timeline, t = [], [], START
for si, sc in enumerate(script):
    if si:
        t += GAP_SCENE - GAP_LINE
    scene = {"scene": sc["scene"], "start": round(t, 3), "lines": []}
    for li, text in enumerate(sc["lines"]):
        x = load(A / "lines" / f"{sc['scene']}_{li}.wav")
        clips.append((t, x))
        scene["lines"].append({"text": text, "start": round(t, 3), "end": round(t + len(x) / SR, 3)})
        t += len(x) / SR + GAP_LINE
    scene["end"] = scene["lines"][-1]["end"]
    timeline.append(scene)

total = round(timeline[-1]["end"] + TAIL, 2)
out = np.zeros(int(total * SR) + SR, dtype="float32")
for t0, x in clips:
    i = int(t0 * SR)
    out[i:i + len(x)] += x
peak = np.abs(out).max()
out = out / peak * 10 ** (-3 / 20)
sf.write(A / "vo.wav", out[: int(total * SR)], SR, subtype="FLOAT")
for i, sc in enumerate(timeline):          # each scene runs until the next one starts
    sc["until"] = timeline[i + 1]["start"] if i + 1 < len(timeline) else total
(A.parent / "timeline.json").write_text(json.dumps({"duration": total, "scenes": timeline}, indent=1), encoding="utf-8")
print("duration", total)
for sc in timeline:
    print(f"{sc['scene']:10s} {sc['start']:7.2f} -> {sc['until']:7.2f}")
