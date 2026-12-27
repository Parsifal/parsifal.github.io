# Set CHROME explicitly for a custom installation.
CHROME ?= $(shell command -v google-chrome || command -v chromium || \
                  command -v chromium-browser || command -v chrome-headless-shell)
ifeq ($(CHROME),)
  CHROME := $(wildcard /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome)
endif
ifeq ($(CHROME),)
  CHROME := $(lastword $(wildcard $(HOME)/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell))
endif

DEFAULT_PDF := andrey-kuranov.pdf
PDF := $(DEFAULT_PDF)
PORT ?= 8000

.PHONY: pdf assets check layout serve
pdf:
	@test -n "$(CHROME)" || { echo "Set CHROME to a Chrome or Chromium executable."; exit 1; }
	@set -eu; \
	dir=$$(mktemp -d "$(abspath $(PDF)).XXXXXX"); \
	trap 'rm -rf "$$dir"' EXIT; \
	tmp="$$dir/resume.pdf"; \
	"$(CHROME)" --headless --disable-gpu --no-pdf-header-footer \
		--user-data-dir="$$dir/profile" --print-to-pdf="$$tmp" "file://$(abspath index.html)"; \
	test "$$(head -c 5 "$$tmp")" = "%PDF-"; \
	tail -c 32 "$$tmp" | grep -q '^%%EOF'; \
	mv "$$tmp" "$(PDF)"
ifeq ($(PDF),$(DEFAULT_PDF))
	@$(MAKE) -s assets
endif

assets:
	python3 _scripts/check_site.py --update-assets

check:
	python3 _scripts/check_site.py

layout:
	python3 _scripts/check_layout.py "$(CHROME)"

serve:
	python3 -m http.server --bind 127.0.0.1 $(PORT)
