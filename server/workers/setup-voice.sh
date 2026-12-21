#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p .data/voice/{model,whisper}
cd .data/voice
python3 -m venv bootstrap
bootstrap/bin/pip install uv==0.14.0
export UV_CACHE_DIR="$PWD/cache" UV_PYTHON_INSTALL_DIR="$PWD/python"
if [[ ! -x venv/bin/python ]]; then bootstrap/bin/uv venv --python 3.12 venv; fi
bootstrap/bin/uv pip install --python venv/bin/python mlx-audio==0.6.12 mlx-whisper==0.4.3 mlx==0.33.0 soundfile==0.14.0 scipy==1.18.1 sentencepiece==0.2.3
download_voice_asset() {
  if [[ ! -s "$2" ]]; then
    curl --retry 3 -fsSL "https://huggingface.co/$1" -o "$2.part"
    mv "$2.part" "$2"
  fi
}
for file in config.json tokenizer.json tokenizer_config.json special_tokens_map.json model.safetensors; do
  download_voice_asset "mlx-community/VoxCPM2-4bit/resolve/dc9e5c187858da5f4a13dc4c247e297339216381/$file" "model/$file"
done
for file in config.json weights.npz; do
  download_voice_asset "mlx-community/whisper-small-mlx/resolve/45f3915923c7a79a5a5b5a7d909d39aeb0e5630e/$file" "whisper/$file"
done
download_voice_asset 'CholoAsis/qnvoice-filipino-voxcpm2-gguf/resolve/87f3d9dffcea97c195755a171da6802bc841ecfc/voice-reference.wav' filipino.wav
echo '082bd750066073c76f248efa63548e1c8662c086360eccc15cdcf8ae27209d50  filipino.wav' | shasum -a 256 -c -
HF_HUB_OFFLINE=1 venv/bin/python - <<'PY'
from pathlib import Path
import mlx.core as mx
import numpy as np
import soundfile as sf
from mlx_audio.tts import load_model
model=load_model("model")
for name,seed,text,style in [
    ("kuya",1302,"Ma, bakit may resibo sa loob ng kanin?","Young Filipino man, warm low voice, casual Manila Tagalog, puzzled, natural conversation"),
    ("tita",1304,"Kasi anak, kasama na diyan ang bayad sa kuryente.","A mature Filipina, dry humor, relaxed conversational Tagalog"),
]:
    if not Path(name+".wav").exists():
        mx.random.seed(seed)
        result=next(model.generate(text=text,instruct=style,max_tokens=100,inference_timesteps=8))
        sf.write(name+".wav",np.asarray(result.audio,dtype="float32"),result.sample_rate)
PY
