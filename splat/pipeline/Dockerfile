# syntax=docker/dockerfile:1
# Built for linux/amd64 (AWS Batch G5/G6). The NVIDIA driver comes from the host through the NVIDIA
# container runtime. CUDA libraries come from the PyTorch wheels, and gsplat is a prebuilt wheel, so
# nothing compiles here and the image needs no CUDA toolkit.
FROM public.ecr.aws/docker/library/ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility \
    UV_LINK_MODE=copy \
    UV_PYTHON_INSTALL_DIR=/opt/python \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg libgl1 libglib2.0-0 libsm6 libxext6 libxrender1 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv python install 3.10 && uv sync --frozen --no-install-project --no-dev --extra train
COPY src ./src
RUN uv sync --frozen --no-dev --extra train
# COLMAP's CUDA build replaces the CPU build so feature extraction and matching use the GPU.
RUN uv pip uninstall pycolmap && uv pip install --no-deps pycolmap-cuda12==4.2.1
ENV PATH="/app/.venv/bin:${PATH}"

CMD ["python", "-m", "splat_pipeline.run_job", "--help"]
