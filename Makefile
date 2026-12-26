# Set CHROME explicitly for a custom installation.
CHROME ?= $(shell command -v google-chrome || command -v chromium || \
                  command -v chromium-browser || command -v chrome-headless-shell)
ifeq ($(CHROME),)
  CHROME := $(wildcard /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome)
endif
ifeq ($(CHROME),)
  CHROME := $(lastword $(wildcard $(HOME)/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell))
endif

DEFAULT_PDF := cv/andrey-kuranov.pdf
PDF := $(DEFAULT_PDF)
LEGACY_PDF := cv/cv.pdf
PORT ?= 8000

# Check the markers Chrome writes at both ends before replacing the download.
define check_pdf
test -s "$(1)" && test "$$(head -c 5 "$(1)")" = '%PDF-' && \
	tail -c 32 "$(1)" | grep -q '^%%EOF' || { echo "Missing or incomplete PDF: $(1)" >&2; exit 1; }
endef

.PHONY: pdf watch serve check assets layout
pdf: $(PDF)
ifeq ($(PDF),$(DEFAULT_PDF))
	@cmp -s "$<" "$(LEGACY_PDF)" || cp "$<" "$(LEGACY_PDF)"
endif

$(PDF): cv/index.html cv/index.css assets/base.css assets/mono.woff2 Makefile
	@test -n "$(CHROME)" || { echo "Set CHROME to a Chrome or Chromium executable."; exit 1; }
	@set -e; \
	dir=$$(mktemp -d "$(abspath $@).XXXXXX"); \
	trap 'rm -rf "$$dir"' EXIT; \
	tmp="$$dir/resume.pdf"; \
	"$(CHROME)" --headless --disable-gpu --no-pdf-header-footer \
		--user-data-dir="$$dir/profile" --print-to-pdf="$$tmp" "file://$(abspath $<)"; \
	$(call check_pdf,$$tmp); \
	mv "$$tmp" "$@"
ifeq ($(PDF),$(DEFAULT_PDF))
	@$(MAKE) -s assets
	@# Only the download URL changed in cv/index.html. Avoid reprinting it in watch mode.
	@touch "$@"
endif

assets:
	python3 _scripts/check_site.py --update-assets

layout:
	python3 _scripts/check_layout.py "$(CHROME)"

watch:
	@while true; do $(MAKE) -s pdf || exit 1; sleep 2; done

serve:
	python3 -m http.server --bind 127.0.0.1 $(PORT)

check:
	node --check index.js
	python3 _scripts/check_site.py
	@$(call check_pdf,$(PDF))
ifeq ($(PDF),$(DEFAULT_PDF))
	@cmp -s "$(PDF)" "$(LEGACY_PDF)" || { echo "Run make pdf to refresh $(LEGACY_PDF)." >&2; exit 1; }
endif
