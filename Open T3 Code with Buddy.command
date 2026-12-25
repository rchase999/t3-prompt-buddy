#!/bin/bash
cd "$(dirname "$0")" || exit 1
for app in /Applications/T3\ Code*.app/Contents/MacOS/* "$HOME"/Applications/T3\ Code*.app/Contents/MacOS/*; do
  if [ -x "$app" ]; then
    ELECTRON_RUN_AS_NODE=1 nohup "$app" "$PWD/open.mjs" >/dev/null 2>&1 &
    exit
  fi
done
echo "I could not find T3 Code in Applications."
