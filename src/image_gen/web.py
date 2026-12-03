import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

from .generation import MAX_SEED, generate_image, select_device


def generation_options(data: object) -> dict:
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")

    prompt = data.get("prompt")
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 2000:
        raise ValueError("Enter a prompt of 1 to 2,000 characters.")

    width, height = data.get("width"), data.get("height")
    for dimension in (width, height):
        if type(dimension) is not int or not 256 <= dimension <= 1024 or dimension % 8:
            raise ValueError("Width and height must be multiples of eight between 256 and 1,024.")

    steps = data.get("steps")
    if type(steps) is not int or not 2 <= steps <= 50:
        raise ValueError("Steps must be between 2 and 50.")

    seed = data.get("seed")
    if seed is not None:
        if not isinstance(seed, str) or not seed.isascii() or not seed.isdecimal() or len(seed) > 20:
            raise ValueError("Enter a seed between 0 and 18,446,744,073,709,551,615.")
        seed = int(seed)
        if seed > MAX_SEED:
            raise ValueError("Enter a seed between 0 and 18,446,744,073,709,551,615.")

    return {"prompt": prompt.strip(), "width": width, "height": height, "steps": steps, "seed": seed}


class ImageHandler(SimpleHTTPRequestHandler):
    generation_lock = Lock()

    def do_POST(self) -> None:
        if self.path != "/api/generate":
            self.respond_error(404, "Unknown endpoint.")
            return

        # The browser and Vite proxy address this server through loopback.
        port = self.server.server_port
        if self.headers.get("Host") not in (f"localhost:{port}", f"127.0.0.1:{port}"):
            self.respond_error(403, "Use the local server address.")
            return
        origin = self.headers.get("Origin")
        if origin is not None and urlsplit(origin).hostname not in ("localhost", "127.0.0.1"):
            self.respond_error(403, "Use the local frontend.")
            return
        if self.headers.get_content_type() != "application/json":
            self.respond_error(415, "Send the generation settings as JSON.")
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= 32768:
                raise ValueError("Invalid request size.")
            settings = generation_options(json.loads(self.rfile.read(length)))
        except (UnicodeError, json.JSONDecodeError):
            self.respond_error(400, "The request contains invalid JSON.")
            return
        except ValueError as error:
            self.respond_error(400, str(error))
            return

        if not self.generation_lock.acquire(blocking=False):
            self.respond_error(409, "An image is already generating. Try again when it finishes.")
            return
        try:
            device = select_device("auto")
            image = generate_image(device=device, **settings)
            with BytesIO() as output:
                image.save(output, format="PNG")
                png = output.getvalue()
        except Exception as error:
            self.respond_error(500, f"Image generation failed. {error}")
            return
        finally:
            self.generation_lock.release()

        self.respond(200, "image/png", png)

    def respond_error(self, status: int, message: str) -> None:
        self.respond(status, "application/json", json.dumps({"error": message}).encode())

    def respond(self, status: int, mime_type: str, data: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve Image Studio on this machine.")
    parser.add_argument("--port", type=int, default=8000, help="Local port (default: 8000)")
    args = parser.parse_args()
    handler = partial(ImageHandler, directory=Path("web/dist").resolve())
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Image Studio · http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
