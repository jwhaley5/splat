# Tasks

Each task says what it leaves behind, so the write-up in section 4 can cite it.

## 1. Build (2026-12-21, branch `experimental/hill-climb`)

- [x] 1.1 `TrainConfig` (`config.py`): 18 settings, environment overrides, defaults equal to the current behaviour. `train.py` reads it; held-out SSIM is reported; `quick` trains and scores only.
- [x] 1.2 The search (`search.py`): knobs with bounds on a log or linear scale, first-improvement moves in random order, step halving, a noise margin, no repeated settings, failed trials remembered, state that round-trips through JSON. 14 tests in `tests/test_search.py` (settings and bounds agree with `TrainConfig`, climbs a synthetic score to its peak, stops when nothing improves, resumes identically). Run with `PYTHONPATH=src uv run --no-project --with pytest pytest tests/test_search.py`.
- [x] 1.3 The job (`hillclimb.py`): trials from saved datasets, scenes reused between trials, state saved to S3 after each, confirmation runs at full length, a timestamped step log and the run's environment in `state.json`.
- [x] 1.4 The script (`splat/scripts/hillclimb.py`): `submit` (job timeout = budget + 40 min), `report [--log]`, `export` (scan ids become "scan A", "scan B").
- [x] 1.5 (2026-12-21) Run on a GPU for the first time as `smoke-1`; it ran to the end without fixes.

## 2. Prepare a run

- [x] 2.1 (2026-12-21, before `smoke-1` and again before `multi-1`) Rebuild the job image: `splat/scripts/build-image.sh` (thin code layer only; the base does not change). Do it only when no other job is running, since `latest` changes under it.
- [x] 2.2 (`multi-1`: `room-test-1`, `1796618529257-uccnh3le` (held-out PSNR 32.3 at defaults), `1796690431903-dm3qjs3w` (23.4). Picked as scans with saved datasets and very different scores; whether they are different rooms is not recorded) Pick two or three scans of different rooms that each have a saved dataset (`work/<id>/dataset.tar` or `scans/<id>/work/dataset.tar`). Write down which and why; the post needs it. Different rooms keep the search from tuning itself to one.
- [ ] 2.3 Check the budget and ceiling: `--steps 6000` per trial, `--budget-minutes 75`, `--max-gaussians 2000000` (the file size the search may buy quality with; 2 M is roughly 500 MB of PLY).

## 3. Run and watch

- [x] 3.1 (`smoke-1` on `room-test-1`; `multi-1` job `dbae1318-2f34-47d0-94f9-865963beb6ea`, 150-minute budget) Submit: `python splat/scripts/hillclimb.py submit <run name> <id>,<id>`. Note the Batch job id and the start time.
- [ ] 3.2 Watch with `report <run> --log`. The first three trials are the current defaults with seeds 0, 1, 2; their mean is the baseline and twice their spread the margin. If one fails, the job stops and says so.
- [ ] 3.3 If the budget ends before the search converges, submit the same run name again to resume; the log keeps one story across attempts.
- [x] 3.4 (`multi-1`, 2026-12-22: noise spread 0.631 over three seeds, margin 0.654; 25 trials, budget ended in pass 1; kept `grow_scale3d` 0.004949 (+0.66) and `absgrad` on (+0.79); full length on room-test-1 at 960 px: PSNR 19.76 -> 20.66, SSIM 0.8287 -> 0.8431, 125 -> 130 MB. Exported to `web/src/writing/data/hillclimb-multi-1.json`, step 9 of the post) When it finishes, read `result.json` via `report`: baseline against best, and the two full-length confirmation runs. A short-run gain that does not show at full length is a result, not a failure; record it.
- [ ] 3.5 Look at the winner's splat in a viewer (`brush --with-viewer`, or the app) beside a splat from the defaults, from a place the camera never went. Write down what changed to the eye: sharper, fewer floaters, or only a better number. Do not publish the images without the owner's approval.

## 4. The write-up

- [x] 4.1 (2026-12-21, run `smoke-1`, one scan) `python splat/scripts/hillclimb.py export <run>` writes `web/src/writing/data/hillclimb-<run>.json`. Commit it with the post.
- [x] 4.2 (2026-12-21: `/writing/hill-climb`, `posts/HillClimbPost.tsx`, `posts/HillClimbFigures.tsx`, maths in `hillclimb.ts` with 8 tests that reproduce the job's own moves; also covers the tilt and `level-without-poses`. Written from a one-room run, and says so) Add a post to `web/src/writing/posts.ts` (component in `posts/`, a cover drawn from the data), in the style of the existing posts: first person, built from the code and the real numbers, SVG figures from the export, maths in a tested TypeScript module. Suggested spine, following the steps above:
  1. The question: why a public scene has more detail and fewer floaters than ours, and what part of that training can change.
  2. Why hill climbing, and what the score is (PSNR + 10 x SSIM on held-out frames; why SSIM is added; what it cannot see).
  3. The search space: the knob table, with bounds and why each exists (`knobs` in the export).
  4. How a pass works, with the step size halving (`pass` and `step_size` on each trial).
  5. The run: score against trial number with accepted trials marked, then one figure per setting that moved.
  6. Did it hold at full length (`confirm_baseline`, `confirm_best`), and what the splat looks like.
  7. What it did not fix: capture. Say the gap that settings cannot close.
  8. Limits: held-out frames from the same video, a small number of scans, noise (`margin`), short runs against full runs.
- [x] 4.3 Link the post from the README section; update the backlog and Done lines in `openspec/changes/writing/proposal.md`; add its task to `openspec/changes/writing/tasks.md`.
- [x] 4.4 (2026-12-21: tsc clean, 58 tests, production build; headless Chrome on the preview build at 375, 768, 1280, 1920 px, no page-level horizontal scroll; the two charts keep a readable min width and scroll inside their panel on a phone; check-ui's min-w hits are those, justified at the site. Hover readout and table view present. Not done: keyboard tab-through) In `web/`: `tsc`, the tests, the production build, and the layout check at 375, 768, 1280 and 1920 px, as the other posts did.

## 6. Fixes after the review of `smoke-1` (2026-12-21)

A review of the branch (opencode, Opus 5.5 on Bedrock, PR #2) and of `smoke-1`'s own numbers found:

- [x] 6.1 Noise: trials 14 and 33 differ only in `prune_opa` 0.005 against 0.004999 and scored 29.912 and 29.493. The job now runs the defaults `--repeats` times (default 3) with seeds 0..n-1; the mean is the score to beat and the margin is max(0.05, 2 x sample SD) (`HillClimber.start`).
- [x] 6.2 `reset_every` does nothing in gsplat 1.5.3 (`step % self.reset_every == 0 & step > 0` is never true), yet `smoke-1` kept a change to it at +0.089. `refine_stop` is overridden by the cap (trials 24, 26, 28 differ only in it: 30.058, 29.933, 29.964). Both removed from `KNOBS`; still settable on a job.
- [x] 6.3 Held-out frames were loaded at each trial's `max_side`, so the winner (1160 px) was scored on bigger frames than the defaults. Trials and confirmation runs now score on the scan loaded at `EVAL_SIDE` = 960 (`train(score_views=...)`).
- [x] 6.4 Normal jobs match master again: torch is seeded only when `TrainConfig.seed` is set (only the hill climb sets it); an empty `EARLY_STOP` means off; the early-stop check computes PSNR only. Environment values that cannot be read are logged and ignored instead of breaking the import, and whole numbers accept `5e5`.
- [x] 6.5 Resume: the random generator's state and the margin are saved with the climber; a resume with different scans, steps, ceiling, seed, repeats, eval size or knobs is refused; each attempt's GPU and versions are kept (`environments`); a finished search goes straight to confirmation and a finished confirmation run is not repeated; partial noise runs are kept.
- [x] 6.6 A scan with no held-out frames stops the job before training; a trial with nothing to score fails instead of crashing. `--max-gaussians` is 0 (no ceiling) or at least the default cap. The export carries each knob's `integer` flag, which `hillclimb.ts` now uses (it had treated `opacity_reg`'s default 0 as a whole number). `quick` runs report `capped_at_step`.
- [x] 6.7 Tests: `tests/test_config.py` (defaults pinned to master's constants, parsing edge cases, `env_overrides` round trip), `tests/test_hillclimb.py` (`run_search` with a fake store and trainer: noise and margin, identical moves after a resume, mid-noise resume, refused resume, finished search, crash during confirmation, failing defaults, best equals defaults, no held-out frames, time budget), `HillClimber.start` tests, and `level_reconstruction` on a synthetic pycolmap model tilted 21 degrees. 120 pass.
- [x] 6.8 The post says what `smoke-1` does and does not show: wins under the measured noise are marked, the full-length comparison is on different-sized frames and one run each, the cap overshoot is explained, pass 2 had tried 8 of 29 moves, and leveling applies to scans solved after the change. The leveling numbers come from `splat/scripts/level_model.py room-test-1`.

## 5. Adopt or drop

- [ ] 5.1 If the winner is better to the eye as well as in the score, change the defaults in `config.py` and note the old and new values in `docs/`; one commit, its own message. If not, leave the defaults and keep the post as a negative result.
- [ ] 5.2 Archive this change once 3.4, 4.2 and 5.1 are done.
