"""Small decisions about when to stop training. Kept free of torch so they can be tested anywhere."""


def should_stop_early(scores: list[float], step: int, total_steps: int, min_gain: float = 0.1) -> bool:
    """Stop when the held-out score gained less than `min_gain` dB over the last two checks.

    Never stops before 40% of the steps, since the first part of training always improves quickly.
    """
    if step < 0.4 * total_steps or len(scores) < 3:
        return False
    return scores[-1] - scores[-3] < min_gain


def reached_cap(count: int, cap: int) -> bool:
    return cap > 0 and count >= cap
