.PHONY: install lint format format-fix test test-watch build run

install:
	npm install

lint:
	npm run lint

format:
	npm run format

format-fix:
	npm run format:fix

test:
	npm run test

test-watch:
	npm run test:watch

build:
	npm run build

run:
	npm run dev
