"""YEBO speech server (starting point).

Runs Meta's Omnilingual ASR model on a GPU computer and answers two addresses:
  POST /transcribe   audio in  -> {"text", "language", "languages", "duration"}
  POST /translate    {"text", "to"} -> {"text"}   (not built yet)

The website never talks to this server directly. It goes through /api/transcribe on Vercel,
which checks the person's account and minutes first and sends the shared SPEECH_SERVER_TOKEN.
"""
import os
import subprocess
import tempfile

from fastapi import FastAPI, Header, HTTPException, Request

TOKEN = os.environ.get("SPEECH_SERVER_TOKEN", "")
MODEL = os.environ.get("YEBO_MODEL", "omniASR_LLM_Unlimited_7B_v2")  # handles long recordings

# YEBO language codes (as used on the website) -> Omnilingual codes. Add more as needed.
LANG = {
    "en": "eng_Latn", "zu": "zul_Latn", "xh": "xho_Latn", "af": "afr_Latn", "st": "sot_Latn",
    "tn": "tsn_Latn", "nso": "nso_Latn", "ts": "tso_Latn", "ve": "ven_Latn", "ss": "ssw_Latn",
    "nr": "nbl_Latn", "sw": "swh_Latn", "ha": "hau_Latn", "yo": "yor_Latn", "ig": "ibo_Latn",
    "am": "amh_Ethi", "om": "gaz_Latn", "so": "som_Latn", "sn": "sna_Latn", "rw": "kin_Latn",
    "ny": "nya_Latn", "ti": "tir_Ethi", "wo": "wol_Latn", "ln": "lin_Latn", "lg": "lug_Latn",
    "fr": "fra_Latn", "pt": "por_Latn", "es": "spa_Latn", "ar": "arb_Arab", "hi": "hin_Deva",
}

app = FastAPI(title="YEBO speech server")
_pipeline = None


def pipeline():
    """Loads the model the first time it is needed (this takes a while and needs a big GPU)."""
    global _pipeline
    if _pipeline is None:
        from omnilingual_asr.models.inference.pipeline import ASRInferencePipeline
        _pipeline = ASRInferencePipeline(model_card=MODEL)
    return _pipeline


def check(auth: str | None):
    if not TOKEN or auth != f"Bearer {TOKEN}":
        raise HTTPException(status_code=401, detail="not allowed")


def to_wav(data: bytes) -> tuple[str, float]:
    """Browsers send webm/ogg/mp4. Convert to 16 kHz mono wav with ffmpeg and measure the length."""
    src = tempfile.NamedTemporaryFile(suffix=".audio", delete=False)
    src.write(data)
    src.close()
    out = src.name + ".wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src.name, "-ac", "1", "-ar", "16000", out], check=True)
    os.unlink(src.name)
    seconds = os.path.getsize(out) / (16000 * 2)  # 16-bit samples
    return out, seconds


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL}


@app.post("/transcribe")
async def transcribe(request: Request, lang: str = "", mine: str = "", authorization: str | None = Header(None)):
    check(authorization)
    audio = await request.body()
    if not audio:
        raise HTTPException(status_code=400, detail="no audio")
    path, seconds = to_wav(audio)
    try:
        # If the person picked a language, tell the model. Otherwise it listens for any language.
        # TODO: add a language-identification step (and use "mine" as a hint) to fill in "language".
        code = LANG.get(lang)
        kwargs = {"lang": [code]} if code else {}
        result = pipeline().transcribe([path], batch_size=1, **kwargs)
        text = result[0] if isinstance(result[0], str) else str(result[0])
    finally:
        os.unlink(path)
    return {"text": text.strip(), "language": lang or None, "languages": [], "duration": round(seconds, 1)}


@app.post("/translate")
async def translate(authorization: str | None = Header(None)):
    check(authorization)
    # TODO: add a translation model here (for example Meta NLLB-200, which covers 200 languages).
    raise HTTPException(status_code=501, detail="translation not built yet")
