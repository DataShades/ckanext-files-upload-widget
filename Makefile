.DEFAULT_GOAL := help
.PHONY: help

help:  ## Display this help message
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

changelog:  ## Compile release changelog, `... bump=0.2.0` to specify version
	git cliff --output CHANGELOG.md $(if $(bump),--tag $(bump))

test-config = test.ini

test-server:  ## Reset DB, run migrations, create admin user, and start flask server
	yes | ckan -c $(test-config) db clean
	ckan -c $(test-config) db upgrade
	yes | ckan -c $(test-config) sysadmin add admin password=password123 email=admin@test.net
	ckan -c $(test-config) run -t

i18n-extract:  ## Update the .pot file with the messages of the Python, JS and templates
	python setup.py extract_messages

i18n-init:  ## Start a new translation, `... locale=de`
	python setup.py init_catalog -l $(locale)

i18n-update:  ## Merge the .pot file into the existing translations
	python setup.py update_catalog

i18n-compile:  ## Compile translations(.po) into .mo files
	python setup.py compile_catalog

test-js:  ## Run tests of the JavaScript
	npm test

typecheck-js:  ## Check the types of the TypeScript sources
	npm run typecheck

watch-scripts:  ## Watch and re-build the JS bundle after every change
	npm run watch-scripts

compile-scripts:  ## Build the JS bundle from assets/ts into assets/scripts
	npm run build-scripts

watch-styles:  ## Watch and re-compile SCSS after every change
	npm run watch-styles

compile-styles:  ## Build production version of CSS assets
	npm run build-styles
