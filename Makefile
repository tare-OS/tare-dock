# Tests, installs and packs Tare Dock. Run "make" to list the targets.
# Needs: gjs (lint, test), msgfmt (build, install, pack), glib-compile-schemas (install), zip (pack)

SHELL := bash
.SHELLFLAGS := -euo pipefail -c

# Also the gettext domain. Both must match metadata.json.
UUID := tare-dock@tare-os
INSTALL_DIR := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

STAGE := build/$(UUID)
ZIP := build/$(UUID).zip

# Everything that ships, besides the schemas and the compiled translations.
SHIPPED := metadata.json extension.js prefs.js stylesheet.css src icons LICENSE

.DEFAULT_GOAL := help
.PHONY: help lint test install uninstall pack clean build

help: ## List the targets
	@awk -F ':.*## ' '/^[a-z]+:.*## / { printf "  make %-10s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

lint: ## Check that the build runner has every library the tests load
	gjs -m tests/lint-libraries.js

test: ## Run the unit tests
	gjs -m tests/run.js

install: build ## Install your local copy into GNOME Shell
	glib-compile-schemas $(STAGE)/schemas
	$(RM) -r "$(INSTALL_DIR)"
	mkdir -p "$(INSTALL_DIR)"
	cp -R $(STAGE)/. "$(INSTALL_DIR)/"
	@echo "Installed to $(INSTALL_DIR). Log out and back in to load it."

uninstall: ## Remove the local install
	$(RM) -r "$(INSTALL_DIR)"

# The schemas are not compiled here: "gnome-extensions install" does that.
pack: lint test build ## Run lint and the tests, then build the extension zip in build/
	$(RM) $(ZIP)
	cd $(STAGE) && zip -qr ../$(UUID).zip .
	@echo "Packed $(ZIP)"

clean: ## Remove build files
	$(RM) -r build

# install and pack both start from this. "build" is also a folder, so it must stay in .PHONY.
build: ## Collect the files that ship in build/ and compile the translations
	$(RM) -r $(STAGE)
	mkdir -p $(STAGE)/schemas
	cp -R $(SHIPPED) $(STAGE)/
	cp schemas/*.gschema.xml schemas/*.gschema.override $(STAGE)/schemas/
	for po in po/*.po; do \
		dir=$(STAGE)/locale/$$(basename "$$po" .po)/LC_MESSAGES; \
		mkdir -p "$$dir"; \
		msgfmt "$$po" -o "$$dir/$(UUID).mo"; \
	done
