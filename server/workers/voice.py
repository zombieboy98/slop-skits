"""Offline Apple Silicon voice production. No network or user-supplied paths."""
import json
import os
import sys
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly

home = Path(__file__).resolve().parents[2] / ".data/voice"
folder = Path(sys.argv[1])
lines = json.loads((folder / "script.json").read_text())
attempt = int(sys.argv[3])


def spread(x):
    pitches = []
    for j in range(0, len(x)-960, 480):
        part = x[j:j+960]
        if np.sqrt(np.mean(part*part)) < .022:
            continue
        ac = np.correlate(part, part, "full")[959:]
        lag = np.argmax(ac[60:320]) + 60
        if ac[lag] > .42 * ac[0]:
            pitches.append(24000 / lag)
    if len(pitches) < 12:
        return None
    low, high = np.percentile(pitches, [10,90])
    return round(float(12 * np.log2(high/low)),2)


def record():
    import mlx.core as mx
    from mlx_audio.tts import load_model

    model = load_model(str(home / "model"))
    mx.set_cache_limit(128 * 1024 * 1024)
    for i, line in enumerate(lines):
        target = folder / f"{i}.pcm"
        if target.exists():
            continue
        mx.random.seed(1302 + attempt * 43 + i)
        result = next(model.generate(
            text=line["line"],
            ref_audio=str(home / (line["voice"] + ".wav")),
            instruct=line["delivery"] if attempt == 0 else None,
            inference_timesteps=7 + attempt,
            max_tokens=110,
        ))
        x = resample_poly(np.asarray(result.audio, dtype=np.float32), 24000, result.sample_rate)
        x = x - np.mean(x)
        peak = np.max(np.abs(x))
        if not np.isfinite(peak) or peak < 0.004:
            continue
        # Trim dead air, keeping the initial consonant and the breath at the end.
        active = np.flatnonzero(np.abs(x) > peak * 0.024)
        x = x[max(0, active[0]-1440):active[-1]+2880]
        seconds = len(x) / 24000
        if not 0.35 <= seconds <= 9.5 or not 2 <= len(line["line"]) / seconds <= 25:
            continue
        x *= min(0.89 / peak, 0.12 / np.sqrt(np.mean(x*x)))
        # Near-constant voiced pitch is a warning, not a test of acting quality.
        semitones = spread(x)
        if seconds >= 1.5 and semitones is not None and semitones < 1.25:
            continue
        ramp = np.linspace(0, 1, 120)
        x[:120] *= ramp
        x[-120:] *= ramp[::-1]
        (x * 32767).astype("<i2").tofile(target)
        print("Recorded", i, round(seconds, 2), flush=True)


def check():
    from difflib import SequenceMatcher
    import mlx_whisper

    def clean(text):
        return "".join(c for c in text.casefold() if c.isalnum())

    scores = []
    for i, line in enumerate(lines):
        target = folder / f"{i}.pcm"
        if not target.exists():
            continue
        x = np.fromfile(target, dtype="<i2").astype(np.float32) / 32768
        heard = mlx_whisper.transcribe(
            resample_poly(x, 2, 3), path_or_hf_repo=str(home / "whisper"),
            language="tl", temperature=0.0, condition_on_previous_text=False,
        )["text"]
        score = SequenceMatcher(None, clean(line["line"]), clean(heard)).ratio()
        scores.append([i, heard, round(score, 2)])
        if score < 0.72:
            target.unlink()
    (folder / f"check-{attempt}.json").write_text(json.dumps(scores, ensure_ascii=False))


if __name__ == "__main__":
    os.environ["HF_HUB_OFFLINE"] = "1"
    if sys.argv[2] == "record":
        record()
    else:
        check()
