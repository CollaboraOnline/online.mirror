# Development container

A ready-made Ubuntu 24.04 environment for working on Collabora Online, with the engine already
built. You only build online, which takes a few minutes instead of hours, and you install nothing
on your own machine except Docker or a browser.

## In the browser: GitHub Codespaces

1. Open https://github.com/CollaboraOnline/online.mirror and sign in to GitHub.
2. Click **Code**, then the **Codespaces** tab, then **Create codespace on main**.
3. Wait for the setup to finish. It downloads the image, switches to the commit the engine was
   built from (branch `work`) and builds online.
4. In the terminal, run `make run`. It prints a document picker link such as
   `https://localhost:9980/browser/<hash>/documents.html`. In the **Ports** tab, copy the
   forwarded address of port 9980 and open it with the same path, `/browser/<hash>/documents.html`.

The free GitHub plan includes 120 core-hours and 15 GB-months of storage a month. The 4-core
machine this container asks for uses 4 core-hours an hour, so the free plan covers about 30 hours
a month. Stop the codespace when you are not using it, and delete it when you are done.

## On your own machine: VS Code or Docker

With VS Code and the Dev Containers extension, open your clone and choose **Reopen in
Container**.

With Docker alone, from the top of your clone:

```bash
docker run -it --rm --security-opt seccomp=unconfined -p 9980:9980 \
    -v "$PWD:/workspace" -w /workspace -u vscode ghcr.io/collaboraonline/online-dev:latest \
    bash -c '.devcontainer/post-create.sh && make run'
```

Then open the document picker link it prints.

## Change something and see it

Edit a file under `browser/` or `wsd/`, stop `make run` with Ctrl+C, and run `make run` again. It
rebuilds only what changed, usually in about a minute, and starts the server. Reload the document
in the browser to see your change.

## Send your change for review

Review happens on Gerrit, not on GitHub. Once per container:

1. Sign in once at https://gerrit.collaboraoffice.com/ so your account exists.
2. Run `.devcontainer/gerrit-setup.sh`. It asks for your Gerrit username, makes an SSH key, shows
   you where to add it in Gerrit, and adds a git remote called `gerrit`.

Then, for each change:

```bash
git commit -a
git push gerrit HEAD:refs/for/main
```

The commit hook adds a `Change-Id` line to your commit message. Keep it when you amend the commit,
so a new push updates the same change. The push prints the address of your change on Gerrit. See
https://collaboraonline.github.io/post/after-push/ for what happens next.

The SSH key lives in the container. If you delete the codespace or the container, run the setup
again and add the new key.

## What to know

- Online compiles against the engine headers, so it must be at the commit the engine was built
  from. `post-create.sh` switches a clean checkout to that commit on the branch `work`. To move to
  a newer main, rebuild the container to get a newer engine.
- Changes you make under `engine/` are not used here: the build uses the prebuilt engine in
  `/opt/engine`. To work on the engine, follow the full build guide.
- Your work branch starts a few days behind main at most. Gerrit accepts a change based on it.
  If a reviewer asks for a rebase, Gerrit's Rebase button usually does it for you.

## The image

The GitHub workflow `.github/workflows/devcontainer-image.yml` builds the image every night on a
GitHub-hosted runner and publishes it as `ghcr.io/collaboraonline/online-dev`, tagged `latest`
and with the commit it was built from. It runs `image/build-and-push.sh`, which works the same way
on any machine with Docker:

1. `image/build-engine.sh` builds the engine in a plain Ubuntu 24.04 container: a release build
   without debug information, so it fits the runner's disk and time limits. Its compiler cache is
   kept between nights. `image/prune-engine.sh` then cuts it down to what online needs.
2. `image/Dockerfile` packages that engine with the build tools online needs.
3. A test clones online at the engine's commit, runs `post-create.sh`, starts the server and
   checks that it answers. The image is only published when that passes.

To build it yourself without publishing, run `NO_PUSH=1 .devcontainer/image/build-and-push.sh`.
