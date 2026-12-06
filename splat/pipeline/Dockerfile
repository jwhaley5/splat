# syntax=docker/dockerfile:1
# The job image: our code on top of the base image (see Dockerfile.base). Only this thin layer
# changes when the pipeline code changes, so a build and push take about a minute.
ARG BASE_IMAGE
FROM ${BASE_IMAGE}

WORKDIR /app
COPY src ./src
ENV PYTHONPATH=/app/src

CMD ["python", "-m", "splat_pipeline.run_job", "--help"]
