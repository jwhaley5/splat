FROM ghcr.io/astral-sh/uv:0.12.10 AS uv

FROM python:3.13-slim
COPY --from=uv /uv /usr/local/bin/uv

WORKDIR /app
ENV HF_HOME=/models/huggingface \
    UV_PYTHON_DOWNLOADS=never

COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-cache

COPY README.md ./
COPY src ./src
RUN uv sync --locked --no-dev --no-editable --no-cache

ENTRYPOINT ["/app/.venv/bin/image-gen"]
