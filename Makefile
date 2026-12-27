# Set CHROME explicitly for a custom installation.
CHROME ?= $(shell command -v google-chrome || command -v chromium || \
                  command -v chromium-browser || command -v chrome-headless-shell)
ifeq ($(CHROME),)
  CHROME := $(wildcard /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome)
endif
ifeq ($(CHROME),)
  CHROME := $(lastword $(wildcard $(HOME)/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell))
endif

PORT ?= 8000

.PHONY: pdf assets check layout serve
pdf:
	python3 -B _scripts/check_pdf.py --chrome "$(CHROME)" "$(PDF)"

assets:
	python3 _scripts/check_site.py --update-assets

check:
	python3 _scripts/check_site.py

layout:
	python3 _scripts/check_layout.py "$(CHROME)"

serve:
	python3 -m http.server --bind 127.0.0.1 $(PORT)
