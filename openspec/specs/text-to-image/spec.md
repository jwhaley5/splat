# Text-to-image generation

## Purpose

Generate PNG images from text prompts locally or in a GPU container.

## Requirements

### Requirement: Generate an image from a prompt
The CLI SHALL generate a PNG from a text prompt using Stable Diffusion XL Base, defaulting to 1024 × 1024, 30 inference steps, and `output.png`.

#### Scenario: Local generation
- **WHEN** a user runs `image-gen PROMPT` with a local output path
- **THEN** the command creates missing parent directories, writes the image, and reports its destination

#### Scenario: Custom generation settings
- **WHEN** the user supplies valid width, height, steps, or a seed
- **THEN** the command uses those values and rejects dimensions that are not positive multiples of eight

### Requirement: Select an inference device
The CLI SHALL support automatic and explicit device selection and reject an unavailable requested device before model download.

#### Scenario: Automatic device selection
- **WHEN** the device is `auto`
- **THEN** the command selects CUDA, Apple Metal, or CPU in that order of availability

### Requirement: Reuse model weights
The application SHALL download model weights on first use and support subsequent runs from the Hugging Face cache.

#### Scenario: Offline cached inference
- **WHEN** model weights are already cached and offline mode is enabled
- **THEN** inference can use the cached weights without downloading them again

### Requirement: Support GPU container execution
The application SHALL provide a Linux amd64 container with the CLI and locked dependencies for execution on a compatible NVIDIA GPU host.

#### Scenario: Container inference
- **WHEN** the container is run with an available GPU and `--device cuda`
- **THEN** it generates the requested image using the same CLI arguments as local execution

### Requirement: Support object storage output
The CLI SHALL accept an `s3://bucket/key` output and use the AWS credential chain for uploads.

#### Scenario: Upload failure
- **WHEN** an object storage upload fails
- **THEN** the command reports the failure and exits with a nonzero status
