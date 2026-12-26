"""Speak lines with Supertonic 3, offline. Runs in the environment that has `supertonic` installed.

    <python with supertonic> speak.py plan.json

plan.json: {"model": dir, "steps": 12, "jobs": [{"text", "voice", "speed", "out"}]}
"""

import json
import sys
import wave

import numpy as np
from supertonic import TTS

with open(sys.argv[1], encoding="utf8") as f:
    plan = json.load(f)
tts = TTS(model_dir=plan["model"], auto_download=False, intra_op_num_threads=4)
styles = {}
for job in plan["jobs"]:
    style = styles.setdefault(job["voice"], None) or tts.get_voice_style(job["voice"])
    styles[job["voice"]] = style
    sound, _ = tts.synthesize(job["text"], voice_style=style, lang="id", total_steps=plan.get("steps", 12), speed=job.get("speed", 1.0), silence_duration=0.28)
    with wave.open(job["out"], "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(tts.sample_rate)
        w.writeframes((np.clip(sound.reshape(-1), -1, 1) * 32767).astype("<i2").tobytes())
