# Image Studio

## Purpose

Provide a local web interface for generating and downloading images from text prompts.

## Requirements

### Requirement: Run the local development interface
The application SHALL offer a React interface and Python API for local development using `uv run dev`.

#### Scenario: Development startup and shutdown
- **WHEN** the developer runs `uv run dev`
- **THEN** the interface runs on port 5173, forwards API requests to port 8001, and both servers stop when the command exits

### Requirement: Generate and download an image
The interface SHALL accept a prompt, dimensions, step count, and optional seed and display the completed image with a PNG download option.

#### Scenario: Valid generation
- **WHEN** a user submits a valid request
- **THEN** the interface displays the generated PNG and offers it for download

#### Scenario: Invalid generation
- **WHEN** a request has a blank prompt, invalid dimensions or steps, or an out-of-range seed
- **THEN** the interface reports an error without clearing the prompt

### Requirement: Serialize inference
The backend SHALL process at most one generation at a time and reuse the loaded model pipeline between requests.

#### Scenario: Concurrent request
- **WHEN** a generation request arrives while another is running
- **THEN** the backend returns a busy response

### Requirement: Serve the built interface
The Python server SHALL serve the built interface and API from the same local origin.

#### Scenario: Built frontend
- **WHEN** the frontend is built and `image-gen-web` is started
- **THEN** the browser can load the interface and call the inference API through that server
