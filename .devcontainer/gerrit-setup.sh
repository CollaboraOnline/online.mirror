#!/bin/bash
# Set up this container to send changes to Gerrit for review: an SSH key, your name and email for
# commits, and a git remote called "gerrit". Run it once per container:
#
#     .devcontainer/gerrit-setup.sh [gerrit-username]
#
# You need a Gerrit account first. Sign in once at https://gerrit.collaboraoffice.com/ and the
# account is created. Your username is under Settings, then Profile.
set -euo pipefail

GERRIT_HOST=gerrit.collaboraoffice.com
GERRIT_PORT=29418
GERRIT_KEYS_URL="https://$GERRIT_HOST/settings/#SSHKeys"
KEY="$HOME/.ssh/id_ed25519"

cd "$(git rev-parse --show-toplevel)"

GERRIT_USER="${1:-}"
if [ -z "$GERRIT_USER" ]; then
    read -r -p "Your Gerrit username: " GERRIT_USER
fi
[ -n "$GERRIT_USER" ] || { echo "A Gerrit username is needed." >&2; exit 1; }

# Codespaces fills in the name and email from your GitHub account. In a container on your own
# machine they may be empty.
for field in name email; do
    if [ -z "$(git config "user.$field" || true)" ]; then
        read -r -p "Your $field for commits: " value
        git config --global "user.$field" "$value"
    fi
done

if [ ! -f "$KEY" ]; then
    mkdir -p "$HOME/.ssh"
    chmod 700 "$HOME/.ssh"
    ssh-keygen -q -t ed25519 -N "" -C "$GERRIT_USER@devcontainer" -f "$KEY"
fi

gerrit_ssh_works() {
    ssh -p "$GERRIT_PORT" -o BatchMode=yes -o StrictHostKeyChecking=accept-new \
        -o ConnectTimeout=10 "$GERRIT_USER@$GERRIT_HOST" 2>&1 | grep -q "Welcome to Gerrit"
}

until gerrit_ssh_works; do
    echo
    echo "Gerrit does not know this container's SSH key yet. Copy the line below,"
    echo "open $GERRIT_KEYS_URL"
    echo "and add it as a new SSH key:"
    echo
    cat "$KEY.pub"
    echo
    read -r -p "Press Enter when you have added it, or Ctrl+C to stop. "
done

URL="ssh://$GERRIT_USER@$GERRIT_HOST:$GERRIT_PORT/online"
if git remote get-url gerrit >/dev/null 2>&1; then
    git remote set-url gerrit "$URL"
else
    git remote add gerrit "$URL"
fi

echo
echo "Ready. To send your commit for review:"
echo
echo "    git commit -a"
echo "    git push gerrit HEAD:refs/for/main"
echo
echo "The push prints the address of your change on Gerrit."
