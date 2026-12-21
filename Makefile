.PHONY: check install typecheck lint test build

# push の前にまとめて確認する。CI(.github/workflows/ci.yml)も同じ内容を回す
check: install typecheck lint test build

install:
	pnpm install --frozen-lockfile

typecheck:
	pnpm typecheck

# 整形と lint。直すときは pnpm format
lint:
	pnpm lint

test:
	pnpm test

# dist/ に拡張機能を出す
build:
	pnpm build
