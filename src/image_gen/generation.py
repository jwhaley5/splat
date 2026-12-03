from functools import lru_cache


MODEL_ID = "stabilityai/stable-diffusion-xl-base-1.0"
MAX_SEED = 2**64 - 1


def select_device(requested: str) -> str:
    import torch

    devices = {
        "cuda": torch.cuda.is_available(),
        "mps": torch.backends.mps.is_available(),
        "cpu": True,
    }
    if requested == "auto":
        return next(device for device, available in devices.items() if available)
    if not devices[requested]:
        raise ValueError(f"{requested} is unavailable on this machine")
    return requested


@lru_cache(maxsize=1)
def load_pipeline(device: str):
    import torch
    from diffusers import StableDiffusionXLPipeline

    dtype = torch.float32 if device == "cpu" else torch.float16
    return StableDiffusionXLPipeline.from_pretrained(
        MODEL_ID,
        torch_dtype=dtype,
        variant="fp16",
        use_safetensors=True,
    ).to(device)


def generate_image(prompt: str, *, device: str, width: int, height: int, steps: int, seed: int | None):
    import torch

    generator = None
    if seed is not None:
        generator = torch.Generator(device="cpu").manual_seed(seed)
    return load_pipeline(device)(
        prompt,
        width=width,
        height=height,
        num_inference_steps=steps,
        generator=generator,
    ).images[0]
