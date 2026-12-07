# Working in this repository

Several Claude threads may work on Pensieve at once, each on its own feature, in its own checkout.

- **Read the shared board first.** It is `SOL-THREADS.md`, beside the main checkout and outside git:
  `cat "$(git rev-parse --path-format=absolute --git-common-dir)/../../SOL-THREADS.md"`.
  It has the machine and phone rules. Keep your thread's row current, list the files you will change, and say there before changing a shared file.
- **Branches.** Feature work happens in a worktree on its own branch, never on `main`. One change per commit, committed only when the owner says. Push the branch and open a pull request to `main` only when the owner says; the owner merges. Never force-push.
- **Build** with `bash tools/build-reader.sh --offline --no-daemon`. It works from any worktree and writes `Pensieve-Reader-Test.apk` in that checkout.
- **The test phone:** take it with `tools/phone-lock.sh take <thread>` before any adb command, and release it once the check is cleaned up.
- **The reader** is edited in `HP-Library/`; keep `original-theme/` in step. The build copies the engine files into `bookshelf-app/app/src/main/assets/engine/`.
- **Keep out of git:** working notes and proposals (keep them untracked), APKs, screenshots of book pages, publisher fonts, and check records (`verification/sol-validation/` is ignored).
