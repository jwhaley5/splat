import argparse
from io import BytesIO
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .generation import MAX_SEED, generate_image, select_device


def positive_int(value: str) -> int:
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("must be positive")
    return number


def dimension(value: str) -> int:
    number = positive_int(value)
    if number % 8:
        raise argparse.ArgumentTypeError("must be a multiple of eight")
    return number


def output_destination(value: str) -> str:
    if "://" in value or value.startswith("s3:"):
        destination = urlsplit(value)
        if (
            destination.scheme != "s3"
            or not destination.netloc
            or not destination.path[1:]
            or destination.query
            or destination.fragment
        ):
            raise argparse.ArgumentTypeError("expected a local path or s3://bucket/key")
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate a PNG with Stable Diffusion XL.")
    parser.add_argument("prompt", help="Description of the image to generate")
    parser.add_argument(
        "--output", type=output_destination, default="output.png",
        help="Local file path or s3://bucket/key (default: output.png)",
    )
    parser.add_argument(
        "--device", choices=("auto", "cuda", "mps", "cpu"), default="auto",
        help="Inference device (default: auto)",
    )
    parser.add_argument("--width", type=dimension, default=1024, help="Width in pixels (default: 1024)")
    parser.add_argument("--height", type=dimension, default=1024, help="Height in pixels (default: 1024)")
    parser.add_argument("--steps", type=positive_int, default=30, help="Inference steps (default: 30)")
    parser.add_argument("--seed", type=int, help="Seed for the random number generator")
    args = parser.parse_args()
    if not args.prompt.strip():
        parser.error("prompt must contain text")
    if args.seed is not None and not 0 <= args.seed <= MAX_SEED:
        parser.error("--seed must be between 0 and 2**64 - 1")

    try:
        device = select_device(args.device)
    except ValueError as error:
        parser.error(str(error))

    try:
        image = generate_image(
            args.prompt,
            device=device,
            width=args.width,
            height=args.height,
            steps=args.steps,
            seed=args.seed,
        )

        if args.output.startswith("s3://"):
            import boto3

            destination = urlsplit(args.output)
            with BytesIO() as png:
                image.save(png, format="PNG")
                png.seek(0)
                boto3.client("s3").upload_fileobj(
                    png, destination.netloc, unquote(destination.path[1:]),
                    ExtraArgs={"ContentType": "image/png"},
                )
        else:
            output_path = Path(args.output)
            output_path.parent.mkdir(parents=True, exist_ok=True)
            image.save(output_path, format="PNG")
    except Exception as error:
        parser.exit(1, f"image-gen: {error}\n")

    print(args.output)
