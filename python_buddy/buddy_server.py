"""
Buddy Local Python AI Server (100% Open-Source, Zero Third-Party APIs)
----------------------------------------------------------------------
Powers:
  1. POST /v1/chat/completions  -> Streaming local LLM via transformers + torch
  2. POST /v1/image             -> Local image generation via diffusers (sd-turbo)
  3. POST /v1/video             -> Local 10-second 30fps MP4 video synthesis
  4. GET  /health               -> Health check

Run:
  pip install -r requirements.txt
  python buddy_server.py
"""

from __future__ import annotations

import base64
import io
import json
import os
import tempfile
import threading
from typing import Any, Generator, List, Optional

import imageio.v2 as imageio
import numpy as np
import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from PIL import Image
from pydantic import BaseModel
from transformers import AutoModelForCausalLM, AutoTokenizer, TextIteratorStreamer

DEFAULT_LLM_MODEL = os.getenv("BUDDY_LLM_MODEL", "Qwen/Qwen2.5-1.5B-Instruct")
DEFAULT_IMG_MODEL = os.getenv("BUDDY_IMG_MODEL", "stabilityai/sd-turbo")

app = FastAPI(title="Buddy Local Python AI Server", version="1.0.0")

# Allow your deployed Buddy web app or localhost frontend to talk to your local Python server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

_llm_lock = threading.Lock()
_tokenizer: Any = None
_model: Any = None
_loaded_llm_name: Optional[str] = None

_img_lock = threading.Lock()
_img_pipe: Any = None


def get_device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def load_llm(model_name: str = DEFAULT_LLM_MODEL):
    global _tokenizer, _model, _loaded_llm_name
    with _llm_lock:
        if _model is not None and _loaded_llm_name == model_name:
            return _tokenizer, _model

        device = get_device()
        dtype = torch.float16 if device != "cpu" else torch.float32
        print(f"[Buddy Python] Loading open-source LLM '{model_name}' on {device}...")

        _tokenizer = AutoTokenizer.from_pretrained(model_name)
        _model = AutoModelForCausalLM.from_pretrained(
            model_name,
            torch_dtype=dtype,
            device_map="auto" if device != "cpu" else None,
        )
        if device == "cpu":
            _model = _model.to("cpu")
        _loaded_llm_name = model_name
        print(f"[Buddy Python] LLM '{model_name}' ready!")
        return _tokenizer, _model


def load_image_pipeline():
    global _img_pipe
    with _img_lock:
        if _img_pipe is not None:
            return _img_pipe
        from diffusers import AutoPipelineForText2Image

        device = get_device()
        dtype = torch.float16 if device != "cpu" else torch.float32
        print(f"[Buddy Python] Loading local Diffusers model '{DEFAULT_IMG_MODEL}' on {device}...")
        pipe = AutoPipelineForText2Image.from_pretrained(
            DEFAULT_IMG_MODEL,
            torch_dtype=dtype,
            variant="fp16" if device != "cpu" else None,
        )
        pipe = pipe.to(device)
        _img_pipe = pipe
        print("[Buddy Python] Image pipeline ready!")
        return _img_pipe


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatCompletionRequest(BaseModel):
    model: Optional[str] = None
    messages: List[ChatMessage]
    temperature: float = 0.7
    max_tokens: int = 512
    stream: bool = True


class ImageRequest(BaseModel):
    prompt: str
    style: str = "cinematic"
    width: int = 512
    height: int = 512
    steps: int = 4


class VideoRequest(BaseModel):
    prompt: str
    style: str = "cinematic"
    duration_seconds: int = 10
    fps: int = 24


@app.get("/health")
def health():
    return {
        "status": "ok",
        "device": get_device(),
        "llm_model": _loaded_llm_name or DEFAULT_LLM_MODEL,
        "image_model": DEFAULT_IMG_MODEL,
    }


@app.post("/v1/chat/completions")
def chat_completions(req: ChatCompletionRequest):
    if not req.messages:
        raise HTTPException(status_code=400, detail="messages cannot be empty")

    model_name = req.model or DEFAULT_LLM_MODEL
    if "/" not in model_name:
        model_name = DEFAULT_LLM_MODEL

    tokenizer, model = load_llm(model_name)
    formatted_msgs = [{"role": m.role, "content": m.content} for m in req.messages]

    prompt_text = tokenizer.apply_chat_template(
        formatted_msgs, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer([prompt_text], return_tensors="pt").to(model.device)

    if not req.stream:
        with torch.no_grad():
            output_ids = model.generate(
                **inputs,
                max_new_tokens=req.max_tokens,
                do_sample=req.temperature > 0,
                temperature=max(0.05, req.temperature),
            )
        gen_ids = output_ids[0][inputs["input_ids"].shape[1] :]
        reply = tokenizer.decode(gen_ids, skip_special_tokens=True)
        return {
            "id": "buddy-local",
            "object": "chat.completion",
            "model": model_name,
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": reply},
                    "finish_reason": "stop",
                }
            ],
        }

    streamer = TextIteratorStreamer(
        tokenizer, skip_prompt=True, skip_special_tokens=True
    )
    gen_kwargs = dict(
        **inputs,
        streamer=streamer,
        max_new_tokens=req.max_tokens,
        do_sample=req.temperature > 0,
        temperature=max(0.05, req.temperature),
    )
    thread = threading.Thread(target=model.generate, kwargs=gen_kwargs, daemon=True)
    thread.start()

    def sse_stream() -> Generator[str, None, None]:
        for token in streamer:
            payload = {
                "id": "buddy-local",
                "object": "chat.completion.chunk",
                "model": model_name,
                "choices": [{"index": 0, "delta": {"content": token}}],
            }
            yield f"data: {json.dumps(payload)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(sse_stream(), media_type="text/event-stream")


@app.post("/v1/image")
def generate_image(req: ImageRequest):
    if not req.prompt.strip():
        raise HTTPException(status_code=400, detail="prompt is required")

    pipe = load_image_pipeline()
    full_prompt = f"{req.prompt.strip()}, {req.style} style, detailed, crisp lighting"
    width = max(256, min(1024, (req.width // 64) * 64))
    height = max(256, min(1024, (req.height // 64) * 64))

    image: Image.Image = pipe(
        prompt=full_prompt,
        num_inference_steps=max(1, min(12, req.steps)),
        guidance_scale=0.0,
        width=width,
        height=height,
    ).images[0]

    buf = io.BytesIO()
    image.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
    return {
        "prompt": req.prompt,
        "width": width,
        "height": height,
        "image_base64": b64,
    }


@app.post("/v1/video")
def generate_video(req: VideoRequest):
    """Generates a 10-second smooth animated MP4 video locally using 4 Diffusers keyframes + Ken Burns motion."""
    if not req.prompt.strip():
        raise HTTPException(status_code=400, detail="prompt is required")

    pipe = load_image_pipeline()
    shots = [
        f"wide establishing shot of {req.prompt}, {req.style}",
        f"medium dynamic shot of {req.prompt}, glowing atmosphere, {req.style}",
        f"dramatic close up of {req.prompt}, detailed lighting, {req.style}",
        f"epic panoramic finale of {req.prompt}, cinematic horizon, {req.style}",
    ]

    keyframes = []
    for shot in shots:
        img = pipe(
            prompt=shot,
            num_inference_steps=4,
            guidance_scale=0.0,
            width=640,
            height=384,
        ).images[0]
        keyframes.append(np.array(img))

    total_frames = max(1, req.duration_seconds * req.fps)
    frames_per_shot = total_frames // len(keyframes)
    h, w, _ = keyframes[0].shape
    rendered_frames = []

    for idx, kf in enumerate(keyframes):
        for f in range(frames_per_shot):
            t = f / max(1, frames_per_shot - 1)
            # Smooth Ken Burns zoom-in / zoom-out crop
            zoom = 1.0 + 0.12 * (t if idx % 2 == 0 else (1.0 - t))
            crop_w = int(w / zoom)
            crop_h = int(h / zoom)
            x0 = (w - crop_w) // 2
            y0 = (h - crop_h) // 2
            cropped = Image.fromarray(kf[y0 : y0 + crop_h, x0 : x0 + crop_w]).resize(
                (w, h), Image.Resampling.BILINEAR
            )
            rendered_frames.append(np.array(cropped))

    tmp = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
    tmp_path = tmp.name
    tmp.close()

    imageio.mimsave(tmp_path, rendered_frames, fps=req.fps)
    return FileResponse(
        tmp_path,
        media_type="video/mp4",
        filename="buddy-10s-video.mp4",
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    print(f"Starting Buddy Local Python Server on http://localhost:{port}")
    uvicorn.run(app, host="0.0.0.0", port=port)
