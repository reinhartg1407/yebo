# YEBO speech server

This is the part that actually listens. It runs Meta's **Omnilingual ASR** model (1,600+ languages) on a computer with a big graphics card (GPU).

**Status: starting point, not running anywhere yet.** Renting a GPU costs money, so nothing is set up until the cost is agreed.

## What it does

- `POST /transcribe` takes a recording and returns `{ "text", "language", "languages", "duration" }`.
- `POST /translate` is a placeholder for translation (for example Meta NLLB-200).
- `GET /health` says whether it is up.

Only the YEBO website's server (`/api/transcribe` on Vercel) calls it, using the shared secret `SPEECH_SERVER_TOKEN`.

## Running it (when the GPU is ready)

1. Rent a GPU machine (the 7B model needs about 17 GB of GPU memory; the smaller `omniASR_LLM_Unlimited_1B_v2` fits on cheaper cards).
2. Build and run the container:
   ```
   docker build -t yebo-speech .
   docker run --gpus all -p 8000:8000 -e SPEECH_SERVER_TOKEN=<long random password> yebo-speech
   ```
3. In Vercel, set `SPEECH_SERVER_URL` to the server's https address and `SPEECH_SERVER_TOKEN` to the same password.

## Still to do

- Language identification, so the app can show which language(s) were spoken without the person picking one.
- Translation.
- Use the person's "My languages" as a hint.
