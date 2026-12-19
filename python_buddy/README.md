# Buddy Local Python Engine (`python_buddy`)

100% open-source Python LLM, Image, 10-Second Video, and Hands-Free Barge-In Voice Assistant — zero third-party APIs or paid keys.

## Packages Used
- **`transformers` + `torch` + `accelerate`** — Runs open-source LLMs (`Qwen/Qwen2.5-1.5B-Instruct` by default, configurable via `BUDDY_LLM_MODEL`) locally on your CPU or GPU.
- **`diffusers` + `pillow`** — Generates local images (`stabilityai/sd-turbo`).
- **`imageio[ffmpeg]` + `numpy`** — Renders 10-second 24/30fps MP4 videos locally.
- **`faster-whisper` + `sounddevice` + `pyttsx3`** — Local speech-to-text, real-time microphone voice activity detection (VAD) for barge-in interruption, and offline text-to-speech.
- **`fastapi` + `uvicorn`** — Connects cleanly to the Buddy web UI (`Engine & Voice` → `My Python Buddy Server`).

## Quick Start (Windows)

1. Install **Python 3.11+** from [python.org/downloads](https://www.python.org/downloads/) (check **"Add python.exe to PATH"**).
2. Double-click `start_windows.bat` (or run in PowerShell):
   ```powershell
   cd python_buddy
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   python buddy_server.py
   ```
3. Open **Buddy** in your browser → click **Engine & Voice** (bottom left) → select **My Python Buddy Server** (`http://localhost:8000/v1/chat/completions`).

## Hands-Free Barge-In Voice CLI (Terminal)

To talk directly in Python where speaking immediately pauses Buddy and listens to you:

```powershell
python voice_cli.py
```
