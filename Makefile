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

test-js:  ## Run tests of the JavaScript
	npm test

watch-styles:  ## Watch and re-compile SCSS after every change
	DEBUG=1 npx gulp dev

compile-styles:  ## Build production version of CSS assets
	npx gulp build
