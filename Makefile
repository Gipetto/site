.PHONY: serve

SVGFLAGS := --config ./svgo.config.mjs
SVGFLAGS_SPRITES := --config ./svgo-sprites.config.mjs
ASSETS := src/assets
PHP_PORT ?= 8123
PHP_BIND ?= 0.0.0.0

install:
	npm ci
	cd scripts/_flickr_auth && make install

serve:
	npm run dev & npm_pid=$$!; \
	php -S $(PHP_BIND):$(PHP_PORT) -t _site scripts/dev-router.php & php_pid=$$!; \
	trap 'kill $$npm_pid $$php_pid 2>/dev/null' EXIT INT TERM; \
	wait $$npm_pid

optimize-svgs:
	npx svgo $(SVGFLAGS_SPRITES) \
		-i $(ASSETS)/icons/icons-sprite.svg \
		-o $(ASSETS)/icons/icons-sprite.optimized.svg
	npx svgo $(SVGFLAGS) \
		-i $(ASSETS)/projects/big-frog.redux.svg \
		-o $(ASSETS)/projects/big-frog.redux.optimized.svg
