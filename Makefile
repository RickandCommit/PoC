.PHONY: build up up-backend down db-prepare test-backend test lint check shell

build:
	docker compose build backend worker

up:
	docker compose up -d --build

up-backend:
	docker compose up -d --build db docling backend worker

down:
	docker compose down

db-prepare:
	docker compose run --rm backend bundle exec rails db:prepare db:seed
	docker compose run --rm -e RAILS_ENV=test backend bundle exec rails db:prepare

test-backend:
	docker compose run --rm -e RAILS_ENV=test backend bundle exec rspec

test: test-backend

lint:
	docker compose run --rm backend bundle exec rubocop

check:
	docker compose config -q
	$(MAKE) lint
	$(MAKE) test

shell:
	docker compose run --rm backend bash
