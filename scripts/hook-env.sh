# Git GUI clients (SourceTree, GitHub Desktop, …) are not started from a terminal, so hooks run
# without the PATH set up in your shell profile and cannot find node or pnpm.
# When either is missing, borrow the PATH of your login shell.
if ! command -v node >/dev/null 2>&1 || ! command -v pnpm >/dev/null 2>&1; then
  hook_shell="${SHELL:-/bin/zsh}"
  hook_path=$("$hook_shell" -lic 'printf "\n%s" "$PATH"' 2>/dev/null | tail -n 1)
  if [ -n "$hook_path" ]; then
    PATH="$hook_path"
    export PATH
  fi

  # Still missing: explain how to fix it instead of failing with a bare "command not found".
  hook_missing=""
  for hook_command in node pnpm; do
    command -v "$hook_command" >/dev/null 2>&1 || hook_missing="$hook_missing $hook_command"
  done
  if [ -n "$hook_missing" ]; then
    case "$hook_shell" in
      */zsh) hook_profile="~/.zprofile or ~/.zshrc" ;;
      */bash) hook_profile="~/.bash_profile (~/.bashrc alone is not read by login shells)" ;;
      *) hook_profile="the startup file of your login shell" ;;
    esac
    cat >&2 <<MESSAGE

✖ Commit stopped: the pre-commit hook cannot find:$hook_missing

  Git GUI clients (SourceTree, GitHub Desktop, …) do not get the PATH of your terminal,
  so this hook asked your login shell ($hook_shell) for it, but the commands are not there either.

  To fix it:
    1. Not installed yet? Install Node (version in .nvmrc) and pnpm (version in package.json).
    2. Works in your terminal? Add the folder that contains them to PATH in
       $hook_profile.
       It must be a real PATH entry: aliases and lazy-loading shell functions do not work here.
    3. Commit again.

MESSAGE
    exit 1
  fi
fi
