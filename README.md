# Image gen

Generate PNGs from text with Python, `uv`, and Stable Diffusion XL Base. See the [OpenSpec specifications](openspec/specs/) for the web, CLI, and Splat Studio behavior.

## Start Image Studio

With `uv` and Node.js 22.12 or newer installed, start from the repository root.

```sh
uv run dev
```

Open [Image Studio](http://127.0.0.1:5173). The command starts the React frontend in Vite with hot reload and the Python API on port 8001. It installs the npm dependencies if Vite is missing. Press Ctrl+C to stop both servers.

Enter a prompt and select **Generate image**. The first generation downloads model weights if needed. The app reuses an existing `.cache/huggingface` cache, and you can set `HF_HOME` to use a different location. Once the preview is ready, select **Download PNG**.

To run the dev servers separately, use `npm run dev` inside `web/` and `uv run image-gen-web --port 8001` from the repository root. To serve the built frontend from Python, run `npm --prefix web run build` followed by `uv run image-gen-web`, then open [port 8000](http://127.0.0.1:8000).

## Run the CLI

```sh
uv sync --locked
uv run image-gen "A lighthouse on a foggy coast, watercolor" --output outputs/lighthouse.png
```

The first run downloads several gigabytes from Hugging Face. Later runs reuse the local cache. The CLI selects CUDA, Apple Metal, or CPU in that order. CPU generation is slower. For a quick smoke test, pass `--width 256 --height 256 --steps 2 --seed 42`.

Set `HF_HOME=.cache/huggingface` to keep the model cache under this checkout. Once that cache is populated, set `HF_HUB_OFFLINE=1` to run from it offline.

## Run on an NVIDIA GPU

Build for Linux `amd64` and run on a host with a CUDA 12.8-compatible NVIDIA driver and the NVIDIA Container Toolkit. The named Docker volume retains downloaded weights between runs on that host.

```sh
docker build --platform linux/amd64 -t image-gen .
mkdir -p outputs
docker run --rm --gpus all \
  -v image-gen-models:/models/huggingface \
  -v "$PWD/outputs:/outputs" \
  image-gen "A lighthouse on a foggy coast, watercolor" \
  --device cuda --output /outputs/lighthouse.png
```

An ECS standalone task or AWS Batch job can use the same image with one GPU requested. Pass the prompt and flags as the container command arguments. To keep the image after the container exits, pass `--output s3://BUCKET/lighthouse.png` and give the task or job role permission to write to that S3 prefix.

[SDXL model card and license](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0)
