# `make run` sets up everything a local build needs and serves the page:
#   - a Python environment in .venv with ONNX Runtime, so the server can run RTMW3D itself
#   - the anatomy model in models/ (needs Node.js; downloads BodyParts3D the first time)
#   - the RTMW3D model in .cache/rtmw/ (230 MB, from Hugging Face)
# macOS and Linux. On Linux with an NVIDIA card: `make run ORT=onnxruntime-gpu`.

PORT   ?= 8731
PYTHON ?= python3
ORT    ?= onnxruntime
MODEL  := rtmw3d-l-fp32.onnx
SOURCE := https://huggingface.co/RabbitDaisuke/rtmw3d-webgpu-onnx/resolve/main/onnx/$(MODEL)
DEPS   := .venv/.installed-$(ORT)

.PHONY: run deps models clean

run: $(DEPS) models/anatomy.json .cache/rtmw/$(MODEL)
	.venv/bin/python tools/serve.py $(PORT)

deps: $(DEPS)

# uv is used when it is there, because it can fetch a Python that ONNX Runtime has wheels for
$(DEPS):
	@if command -v uv >/dev/null 2>&1; then \
		uv venv --allow-existing --python 3.12 .venv && uv pip install --python .venv/bin/python $(ORT) numpy; \
	else \
		$(PYTHON) -m venv .venv && .venv/bin/python -m pip install --upgrade pip && .venv/bin/python -m pip install $(ORT) numpy; \
	fi
	@rm -f .venv/.installed-* && touch $@

models: models/anatomy.json

models/anatomy.json:
	node tools/build-models.mjs

.cache/rtmw/$(MODEL):
	@mkdir -p .cache/rtmw
	curl -L --fail --progress-bar -o $@.part $(SOURCE)
	mv $@.part $@

clean:
	rm -rf .venv
