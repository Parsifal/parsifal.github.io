# Set CHROME explicitly for a custom installation.
CHROME ?= $(shell command -v google-chrome || command -v chromium || command -v chrome-headless-shell)
ifeq ($(CHROME),)
  CHROME := $(wildcard /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome)
endif
ifeq ($(CHROME),)
  CHROME := $(lastword $(wildcard $(HOME)/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell))
endif

PDF := cv/andrey-kuranov.pdf

$(PDF): cv/index.html cv/index.css assets/base.css assets/mono.woff2 Makefile
	@test -n "$(CHROME)" || { echo "Set CHROME to a Chrome or Chromium executable."; exit 1; }
	@set -e; \
	dir=$$(mktemp -d "$(abspath $@).XXXXXX"); \
	tmp="$$dir/resume.pdf"; \
	trap 'rm -f "$$tmp"; rmdir "$$dir"' EXIT; \
	"$(CHROME)" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf="$$tmp" "file://$(abspath $<)"; \
	test -s "$$tmp"; \
	mv "$$tmp" "$@"

.PHONY: watch
watch:
	@while true; do $(MAKE) -s $(PDF) || exit 1; sleep 2; done
