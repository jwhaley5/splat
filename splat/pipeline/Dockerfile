# syntax=docker/dockerfile:1
# Built for linux/amd64 (AWS Batch G5/G6). The NVIDIA driver and its Vulkan ICD come from the host
# through the NVIDIA container runtime; this image only needs the Vulkan loader.
FROM ubuntu:24.04

ARG BRUSH_VERSION=v0.3.0
ENV DEBIAN_FRONTEND=noninteractive \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics \
    UV_LINK_MODE=copy \
    UV_PYTHON_INSTALL_DIR=/opt/python \
    BRUSH_BIN=/usr/local/bin/brush_app

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates curl xz-utils ffmpeg libvulkan1 vulkan-tools \
        libgl1 libxkbcommon0 libxkbcommon-x11-0 libwayland-client0 libx11-6 libxcb1 \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL "https://github.com/ArthurBrussee/brush/releases/download/${BRUSH_VERSION}/brush-app-x86_64-unknown-linux-gnu.tar.xz" \
    | tar -xJ --strip-components=1 --wildcards -C /usr/local/bin '*/brush_app'

COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv python install 3.12 && uv sync --frozen --no-install-project --no-dev
COPY src ./src
RUN uv sync --frozen --no-dev
ENV PATH="/app/.venv/bin:${PATH}"

CMD ["python", "-m", "splat_pipeline.run_job", "--help"]
