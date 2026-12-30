#!/usr/bin/env sh
# Starts the Kvizeris delegator session in this folder with the project settings.
# Model and thinking level come from .pi/settings.json (GLM 5.4).
cd "$(dirname "$0")" || exit 1
exec pi --approve "$@"
