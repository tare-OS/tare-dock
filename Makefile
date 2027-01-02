# Tests, installs and packs Tare Dock. Run "make" to list the targets.
# Needs: glib-compile-schemas and msgfmt (check, build, install, pack), shellcheck, shfmt, appstreamcli and desktop-file-validate (check),
#        gjs (check, test), zip (pack), xgettext and msgmerge (mergepo)

SHELL := bash
.SHELLFLAGS := -euo pipefail -c

# Also the gettext domain. Both must match metadata.json.
UUID := tare-dock@tare-os
INSTALL_DIR := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

STAGE := build/$(UUID)
ZIP := build/$(UUID).zip

# Everything that ships, besides the schemas and the compiled translations.
SHIPPED := metadata.json extension.js prefs.js stylesheet.css src icons data LICENSE

# What has text to translate. Sorted, so that the template keeps its order.
POT_FILE := po/$(UUID).pot
PO_FILES := $(wildcard po/*.po)
TRANSLATABLE := extension.js prefs.js $(sort $(shell find src -name '*.js'))

SCRIPTS := tools/measure.sh .github/scripts/install-build-tools.sh .github/scripts/stamp-version.sh

.DEFAULT_GOAL := help
.PHONY: help check test install uninstall pack mergepo clean build

# Quiet by default: a target prints what it is doing and a ✓ or ✗ for each step.
# "make V=1 <target>" also shows every command, and "make V=1 test" names every test.
ifndef V
.SILENT:
endif

# Colours only when the output is a terminal, and never when NO_COLOR is set.
ifdef MAKE_TERMOUT
ifndef NO_COLOR
CYAN := \033[1;36m
GREEN := \033[1;32m
RED := \033[1;31m
RESET := \033[0m
endif
endif

SAY := printf '%b\n'

# $(call step,<label>,<command>) runs the command, then prints the label with a ✓, or with a ✗ if it failed.
# The command runs in a subshell so that a failure anywhere in it counts, also inside a loop or an "a && b" list.
# The label cannot hold a comma or a single quote, and the command cannot hold a comma.
step = trap 'printf "%b\n" "   $(RED)✗$(RESET) $(1)" >&2' ERR; \
	( $(2) ); \
	$(SAY) "   $(GREEN)✓$(RESET) $(1)"

# The package that has a tool, where the two are not named alike.
package_msgfmt := gettext
package_xgettext := gettext
package_msgmerge := gettext
package_glib-compile-schemas := libglib2.0-bin
package_appstreamcli := appstream
package_desktop-file-validate := desktop-file-utils

# need-<tool> stops with the package to install when the tool is missing.
# A target lists these first, so that a missing tool is reported before any work is done.
need-%:
	command -v $* >/dev/null || { $(SAY) "$(RED)❌ $* is not installed: sudo apt install $(or $(package_$*),$*)$(RESET)" >&2; exit 1; }

help: ## List the targets
	@awk -F ':.*## ' '/^[a-z]+:.*## / { printf "  make %-10s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

check: need-gjs need-glib-compile-schemas need-msgfmt need-shellcheck need-shfmt need-appstreamcli need-desktop-file-validate ## Check the imports, the dock state's fields, the schemas, the translations, the scripts and what the store reads
	@$(SAY) "$(CYAN)🔎 Checking...$(RESET)"
	$(call step,Library check,gjs -m tests/lint-libraries.js)
	$(call step,Import boundaries,gjs -m tests/lint-imports.js)
	$(call step,Dock state fields,gjs -m tests/lint-state.js)
	$(call step,Schemas,glib-compile-schemas --strict --dry-run schemas)
	$(call step,Translations,for po in po/*.po; do msgfmt --check-format -o /dev/null "$$po"; done)
	$(call step,Scripts,shellcheck $(SCRIPTS) && shfmt -d $(SCRIPTS))
	$(call step,Store description,appstreamcli validate --no-net data/*.metainfo.xml)
	$(call step,Launcher,desktop-file-validate data/*.desktop)

test: need-gjs ## Run the unit tests
	@$(SAY) "$(CYAN)🧪 Running the unit tests...$(RESET)"
	$(call step,Unit tests,gjs -m tests/run.js $(if $(V),--verbose))

install: need-glib-compile-schemas need-msgfmt build ## Install your local copy into GNOME Shell
	@$(SAY) "$(CYAN)🚀 Installing to $(INSTALL_DIR)...$(RESET)"
	$(call step,Compile the schemas,glib-compile-schemas $(STAGE)/schemas)
	$(call step,Remove the previous install,$(RM) -r "$(INSTALL_DIR)")
	$(call step,Copy the build,mkdir -p "$(INSTALL_DIR)" && cp -R $(STAGE)/. "$(INSTALL_DIR)/")
	@$(SAY) "$(GREEN)✅ Installed. Log out and back in to load it.$(RESET)"

uninstall: ## Remove the local install
	@$(SAY) "$(CYAN)🧹 Uninstalling...$(RESET)"
	$(call step,Remove $(INSTALL_DIR),$(RM) -r "$(INSTALL_DIR)")

# The schemas are not compiled here: "gnome-extensions install" does that.
pack: need-zip need-gjs need-msgfmt check test build ## Run the checks and the tests, then build the extension zip in build/
	@$(SAY) "$(CYAN)📦 Packing $(ZIP)...$(RESET)"
	$(call step,Remove the previous zip,$(RM) $(ZIP))
	$(call step,Zip the build,cd $(STAGE) && zip -qr ../$(UUID).zip .)
	@$(SAY) "$(GREEN)✅ Packed $(ZIP)$(RESET)"

mergepo: need-xgettext need-msgmerge ## Write the translation template from the source, then update the translations
	@$(SAY) "$(CYAN)🌍 Updating the translations...$(RESET)"
	$(call step,Write $(POT_FILE),xgettext --language=JavaScript --from-code=UTF-8 --package-name=$(UUID) -o $(POT_FILE) $(TRANSLATABLE))
	$(call step,Update the languages,for po in $(PO_FILES); do msgmerge --quiet --no-fuzzy-matching --backup=none --update "$$po" $(POT_FILE); done)

clean: ## Remove build files
	@$(SAY) "$(CYAN)🧹 Cleaning...$(RESET)"
	$(call step,Remove build,$(RM) -r build)

# install and pack both start from this. "build" is also a folder, so it must stay in .PHONY.
build: need-msgfmt ## Collect the files that ship in build/ and compile the translations
	@$(SAY) "$(CYAN)📦 Building $(STAGE)...$(RESET)"
	$(call step,Empty the build folder,$(RM) -r $(STAGE) && mkdir -p $(STAGE)/schemas)
	$(call step,Copy the extension files,cp -R $(SHIPPED) $(STAGE)/)
	$(call step,Copy the schemas,cp schemas/*.gschema.xml schemas/*.gschema.override $(STAGE)/schemas/)
	$(call step,Compile the translations,for po in po/*.po; do \
		dir=$(STAGE)/locale/$$(basename "$$po" .po)/LC_MESSAGES; \
		mkdir -p "$$dir"; \
		msgfmt "$$po" -o "$$dir/$(UUID).mo"; \
	done)
	@$(SAY) "$(GREEN)✅ Built $(STAGE)$(RESET)"
