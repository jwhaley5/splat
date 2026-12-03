import argparse
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
from time import sleep


def main() -> int:
    parser = argparse.ArgumentParser(description="Start the Python API and Vite development server.")
    parser.parse_args()

    root = Path.cwd()
    frontend = root / "web"
    if not (frontend / "package.json").is_file():
        parser.exit(1, "Run uv run dev from the image-gen repository root.\n")

    node = shutil.which("node")
    if node is None:
        parser.exit(1, "Install Node.js to run the Vite development server.\n")

    vite = frontend / "node_modules" / "vite" / "bin" / "vite.js"
    if not vite.is_file():
        npm = shutil.which("npm")
        if npm is None:
            parser.exit(1, "Install npm to set up the frontend dependencies.\n")
        install = subprocess.run([npm, "ci"], cwd=frontend)
        if install.returncode:
            return install.returncode

    environment = os.environ.copy()
    model_cache = root / ".cache" / "huggingface"
    if (model_cache / "hub").is_dir():
        environment.setdefault("HF_HOME", str(model_cache))

    def exit_on_term(signum, _frame):
        raise SystemExit(128 + signum)

    children = []
    previous_handler = signal.signal(signal.SIGTERM, exit_on_term)
    try:
        backend = subprocess.Popen([sys.executable, "-m", "image_gen.web", "--port", "8001"], env=environment)
        children.append(backend)
        browser_server = subprocess.Popen([node, str(vite)], cwd=frontend)
        children.append(browser_server)

        while True:
            for child in children:
                status = child.poll()
                if status is not None:
                    return status if status >= 0 else 128 - status
            sleep(0.2)
    except KeyboardInterrupt:
        return 130
    finally:
        signal.signal(signal.SIGTERM, previous_handler)
        for child in children:
            if child.poll() is None:
                child.terminate()
        for child in children:
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
