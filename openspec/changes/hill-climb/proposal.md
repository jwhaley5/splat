# Proposal

## Status

IN PROGRESS (2026-12-21). Built, and run once on one scan (`smoke-1`, 38 trials, written up at `/writing/hill-climb`). A review of that run found the method too loose: run-to-run noise (0.42 between two trials differing only by rounding) was eight times the fixed 0.05 margin, two searched settings do nothing (`reset_every` is a no-op in gsplat 1.5.3; `refine_stop` is overridden by the Gaussian cap), and held-out frames were scored at each trial's `max_side`. Fixed the same day (section 6 of `tasks.md`); a three-scan run with the fixed method (`multi-1`) is the next record. Branch `experimental/hill-climb`.

## Why

A scan from the app has far less detail and more floaters than the best public splats. One compared scene (superspl.at/scene/7920239d) was captured as about 2,500 stills from a 50 MP camera; ours is 240 frames of phone video, trained at 960 px with a 500k-Gaussian cap and early stopping. Most of that gap is capture, but the training settings have only ever been compared by hand, a few at a time (`docs/status-2026-12-06.md`). The owner wants to search them automatically and to write the process up as a post in the same style as the other posts in `/writing`, so the run has to leave behind a record complete enough to write from.

## What Changes

- **Settings in one place.** `splat_pipeline/config.py` holds `TrainConfig`: densification thresholds, learning rates, loss weights, regularizers, the Gaussian cap and the training resolution. Each can be set on a job with an environment variable. The defaults are today's behaviour, so nothing changes for a normal scan.
- **A search.** `splat_pipeline/search.py` is a hill climb: try each setting one step up and down from the best so far, keep a change that wins by more than the noise margin, halve the step when a whole pass finds nothing. The margin is measured, not assumed: the starting settings train three times with different seeds, their mean is the score to beat and twice their spread is the margin (never below 0.05). It is plain Python and tested without a GPU.
- **A job.** `splat_pipeline/hillclimb.py` runs trials from the saved COLMAP datasets (no video, no COLMAP), scores held-out PSNR plus 10 x SSIM averaged over several scans on the same held-out frames at 960 px whatever size a trial trains at, saves its state to S3 after every training run so a Spot reclaim resumes (and refuses a resume with different scans, steps, ceiling or seed), and finishes by training the defaults and the winner at full length to check that a gain from short runs holds.
- **A record for the write-up.** `work/hillclimb/<run>/state.json` holds the search rules, the knob table with bounds, the GPU and library versions, each scan's training and held-out views and point count, a timestamped log of every step, and every trial with its pass, step size, score, PSNR, SSIM, Gaussians and time. `result.json` holds the baseline against the winner and the confirmation runs. `hillclimb.py export` turns both into one JSON file under `web/src/writing/data/` for the post.
- **A post.** One entry in `/writing`, written from that file after the run (task 4). It follows the owner's rules for posts.

## Owner's rules that apply (from `writing`)

- First-person engineering write-up of how it works and what it found, not a lesson; about Gaussian splatting and the capture-to-splat pipeline.
- Figures drawn as inline SVG from real numbers, with its maths in a tested TypeScript module and equations in MathML; nothing loaded from other sites; no new dependencies.
- No photos, frames or renders of a scan, and no floor plan of the owner's home, unless the owner approves that one by one. The export therefore carries numbers only and the winner's `scene.ply` stays in S3.
- Say what was not measured. The score is held-out frames from the same video, so it measures fit along the camera path, not how the splat looks from elsewhere; the post must not present a score gain as proof of better-looking splats unless the winner has been looked at in a viewer.

## Out of scope

- Changing capture (stills, more frames, higher resolution). That is the largest lever but is a separate change; the post should say so.
- Adopting a winner as the default. That happens by hand after the confirmation runs and a look at the splat, with its own commit.
- Searching COLMAP, frame-picking or alignment settings.

## Capabilities

### New Capabilities
- `hill-climb`: searching the training settings on saved scans and recording the run.

## Impact

- `splat/pipeline/src/splat_pipeline/`: new `config.py`, `search.py`, `hillclimb.py`; `train.py` takes a `TrainConfig`, reports held-out SSIM, and has a `quick` mode that trains and scores only.
- `splat/scripts/hillclimb.py`: `submit`, `report`, `export`.
- `splat/README.md`: how to run it. No Terraform change: the job writes under `work/`, which the job role already covers; a search runs as one Batch job with its own timeout.
- Cost: about $1.30 for `smoke-1` (75-minute search plus confirmation on a g5.2xlarge Spot instance); a 150-minute three-scan search is about $2-3.
- The job image must be rebuilt (`splat/scripts/build-image.sh`) before the first run.
