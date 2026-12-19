"""
Buddy Python Hands-Free Voice Assistant with Real-Time Barge-In Interruption
----------------------------------------------------------------------------
100% Open-Source Python (Zero Third-Party APIs):
  - sounddevice + numpy : Continuous microphone Voice Activity Detection (VAD)
  - faster-whisper      : Local speech-to-text transcription
  - transformers + torch: Local open-source LLM (Qwen2.5 / SmolLM2)
  - pyttsx3             : Local offline speech synthesis that IMMEDIATELY STOPS
                          the moment you start talking to interrupt Buddy!

Run:
  pip install -r requirements.txt
  python voice_cli.py
"""

from __future__ import annotations

import os
import queue
import tempfile
import threading
import time
import wave

import numpy as np
import pyttsx3
import sounddevice as sd
import torch
from faster_whisper import WhisperModel
from transformers import AutoModelForCausalLM, AutoTokenizer

LLM_MODEL = os.getenv("BUDDY_LLM_MODEL", "Qwen/Qwen2.5-1.5B-Instruct")
WHISPER_SIZE = os.getenv("BUDDY_WHISPER_MODEL", "base.en")

SAMPLE_RATE = 16000
BLOCK_DURATION = 0.05  # 50ms chunks
BLOCK_SIZE = int(SAMPLE_RATE * BLOCK_DURATION)
SPEECH_THRESHOLD = 0.025  # Adjust higher in noisy rooms
SILENCE_SECONDS = 1.1     # Pause duration to finish an utterance

SYSTEM_PROMPT = (
    "You are Buddy, a warm, helpful, independent personal AI assistant. "
    "Reply naturally in 2 to 4 crisp spoken sentences with no markdown formatting."
)


class InterruptibleSpeaker:
    """Speaks text locally and immediately halts if stop() is triggered by user speech."""

    def __init__(self) -> None:
        self._speaking = threading.Event()
        self._stop_flag = threading.Event()
        self._engine_lock = threading.Lock()
        self._engine: pyttsx3.Engine | None = None

    @property
    def is_speaking(self) -> bool:
        return self._speaking.is_set()

    def stop(self) -> None:
        self._stop_flag.set()
        with self._engine_lock:
            if self._engine is not None:
                try:
                    self._engine.stop()
                except Exception:
                    pass

    def speak_async(self, text: str) -> threading.Thread:
        self._stop_flag.clear()

        def _worker() -> None:
            self._speaking.set()
            try:
                engine = pyttsx3.init()
                engine.setProperty("rate", 175)
                with self._engine_lock:
                    self._engine = engine
                if not self._stop_flag.is_set():
                    engine.say(text)
                    engine.runAndWait()
            finally:
                with self._engine_lock:
                    self._engine = None
                self._speaking.clear()

        t = threading.Thread(target=_worker, daemon=True)
        t.start()
        return t


def save_wav(audio: np.ndarray, path: str) -> None:
    pcm = np.clip(audio, -1.0, 1.0)
    pcm16 = (pcm * 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm16.tobytes())


def main() -> None:
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32

    print(f"[Buddy] Loading local Whisper STT ({WHISPER_SIZE})...")
    whisper = WhisperModel(WHISPER_SIZE, device=device, compute_type="int8")

    print(f"[Buddy] Loading local LLM ({LLM_MODEL}) on {device}...")
    tokenizer = AutoTokenizer.from_pretrained(LLM_MODEL)
    model = AutoModelForCausalLM.from_pretrained(
        LLM_MODEL,
        torch_dtype=dtype,
        device_map="auto" if device == "cuda" else None,
    )
    if device == "cpu":
        model = model.to("cpu")

    speaker = InterruptibleSpeaker()
    history = [{"role": "system", "content": SYSTEM_PROMPT}]
    audio_q: queue.Queue[np.ndarray] = queue.Queue()

    def audio_callback(indata, frames, time_info, status):
        audio_q.put(indata[:, 0].copy())

    print("\n=== Buddy Python Voice Ready ===")
    print("Just start speaking! Talk anytime while Buddy is replying to interrupt & pause Buddy.")
    print("Press Ctrl+C to quit.\n")

    recorded: list[np.ndarray] = []
    recording = False
    silence_blocks = 0
    max_silence_blocks = int(SILENCE_SECONDS / BLOCK_DURATION)
    barge_in_blocks = 0

    with sd.InputStream(
        samplerate=SAMPLE_RATE,
        channels=1,
        blocksize=BLOCK_SIZE,
        dtype="float32",
        callback=audio_callback,
    ):
        while True:
            chunk = audio_q.get()
            rms = float(np.sqrt(np.mean(chunk * chunk)))

            # Real-time barge-in: if user speaks while Buddy is talking, IMMEDIATELY stop Buddy!
            if speaker.is_speaking:
                if rms > SPEECH_THRESHOLD * 1.4:
                    barge_in_blocks += 1
                    if barge_in_blocks >= 3:  # ~150ms of user voice
                        print("\n[Interrupted — listening to you...]")
                        speaker.stop()
                        barge_in_blocks = 0
                        recording = True
                        recorded = [chunk]
                        silence_blocks = 0
                else:
                    barge_in_blocks = 0
                continue

            if rms > SPEECH_THRESHOLD:
                if not recording:
                    print("\n[Listening...]", end="", flush=True)
                    recording = True
                    recorded = []
                recorded.append(chunk)
                silence_blocks = 0
            elif recording:
                recorded.append(chunk)
                silence_blocks += 1
                if silence_blocks >= max_silence_blocks:
                    recording = False
                    audio_data = np.concatenate(recorded)
                    recorded = []

                    if len(audio_data) < SAMPLE_RATE * 0.35:
                        continue

                    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                        wav_path = tf.name
                    try:
                        save_wav(audio_data, wav_path)
                        segments, _ = whisper.transcribe(wav_path, language="en")
                        user_text = " ".join(seg.text.strip() for seg in segments).strip()
                    finally:
                        if os.path.exists(wav_path):
                            os.remove(wav_path)

                    if not user_text:
                        continue

                    print(f"\nYou: {user_text}")
                    history.append({"role": "user", "content": user_text})
                    history = [history[0]] + history[-10:]

                    prompt = tokenizer.apply_chat_template(
                        history, tokenize=False, add_generation_prompt=True
                    )
                    inputs = tokenizer([prompt], return_tensors="pt").to(model.device)
                    with torch.no_grad():
                        out = model.generate(
                            **inputs, max_new_tokens=180, do_sample=True, temperature=0.7
                        )
                    reply = tokenizer.decode(
                        out[0][inputs["input_ids"].shape[1] :], skip_special_tokens=True
                    ).strip()

                    print(f"Buddy: {reply}")
                    history.append({"role": "assistant", "content": reply})
                    speaker.speak_async(reply)
                    time.sleep(0.15)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nGoodbye!")
