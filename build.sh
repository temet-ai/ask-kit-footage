#!/bin/sh
# Makes the kit's own Python environment in .venv: numpy, scipy, OpenCV and pycolmap.
# Run by ask-kit at install; run it by hand after `ask-kit kit link`.
set -e
cd "$(dirname "$0")"
if command -v uv >/dev/null 2>&1; then
  uv venv --quiet --allow-existing --python 3.12 .venv 2>/dev/null || uv venv --quiet --allow-existing .venv
  uv pip install --quiet --python .venv/bin/python -r requirements.txt
else
  python3 -m venv .venv
  .venv/bin/python -m pip install --quiet --upgrade pip
  .venv/bin/python -m pip install --quiet -r requirements.txt
fi
.venv/bin/python -c "import cv2, numpy, pycolmap, scipy; print('footage kit: Python', __import__('sys').version.split()[0], 'pycolmap', pycolmap.__version__, 'OpenCV', cv2.__version__)"
