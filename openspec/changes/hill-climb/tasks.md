# Tasks

Each task says what it leaves behind, so the write-up in section 4 can cite it.

## 1. Build (2026-12-21, branch `experimental/hill-climb`)

- [x] 1.1 `TrainConfig` (`config.py`): 18 settings, environment overrides, defaults equal to the current behaviour. `train.py` reads it; held-out SSIM is reported; `quick` trains and scores only.
- [x] 1.2 The search (`search.py`): knobs with bounds on a log or linear scale, first-improvement moves in random order, step halving, a noise margin, no repeated settings, failed trials remembered, state that round-trips through JSON. 14 tests in `tests/test_search.py` (settings and bounds agree with `TrainConfig`, climbs a synthetic score to its peak, stops when nothing improves, resumes identically). Run with `PYTHONPATH=src uv run --no-project --with pytest pytest tests/test_search.py`.
- [x] 1.3 The job (`hillclimb.py`): trials from saved datasets, scenes reused between trials, state saved to S3 after each, confirmation runs at full length, a timestamped step log and the run's environment in `state.json`.
- [x] 1.4 The script (`splat/scripts/hillclimb.py`): `submit` (job timeout = budget + 40 min), `report [--log]`, `export` (scan ids become "scan A", "scan B").
- [ ] 1.5 Not yet checked: `train.py` and `hillclimb.py` have only been compiled, not run; they need a CUDA GPU. The first run is the test. Expect to fix small things.

## 2. Prepare a run

- [ ] 2.1 Rebuild the job image: `splat/scripts/build-image.sh` (thin code layer only; the base does not change). Do it only when no other job is running, since `latest` changes under it.
- [ ] 2.2 Pick two or three scans of different rooms that each have a saved dataset (`work/<id>/dataset.tar` or `scans/<id>/work/dataset.tar`). Write down which and why; the post needs it. Different rooms keep the search from tuning itself to one.
- [ ] 2.3 Check the budget and ceiling: `--steps 6000` per trial, `--budget-minutes 75`, `--max-gaussians 2000000` (the file size the search may buy quality with; 2 M is roughly 500 MB of PLY).

## 3. Run and watch

- [ ] 3.1 Submit: `python splat/scripts/hillclimb.py submit <run name> <id>,<id>`. Note the Batch job id and the start time.
- [ ] 3.2 Watch with `report <run> --log`. The first trial is the current defaults; its score is the baseline. If it fails, the job stops and says so.
- [ ] 3.3 If the budget ends before the search converges, submit the same run name again to resume; the log keeps one story across attempts.
- [ ] 3.4 When it finishes, read `result.json` via `report`: baseline against best, and the two full-length confirmation runs. A short-run gain that does not show at full length is a result, not a failure; record it.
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

## 5. Adopt or drop

- [ ] 5.1 If the winner is better to the eye as well as in the score, change the defaults in `config.py` and note the old and new values in `docs/`; one commit, its own message. If not, leave the defaults and keep the post as a negative result.
- [ ] 5.2 Archive this change once 3.4, 4.2 and 5.1 are done.
