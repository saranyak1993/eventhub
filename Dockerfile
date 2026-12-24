# ══════════════════════════════════════════════════════════════════════════════
# EventHub Playwright test runner
#
# Official Playwright image: Node.js + Chromium + all OS libraries pre-installed.
# The image tag MUST match the @playwright/test version in package-lock.json
# (currently 1.58.2) so the bundled browser matches the test runner.
#
# Run everything with:   docker compose up --build
# ══════════════════════════════════════════════════════════════════════════════
FROM mcr.microsoft.com/playwright:v1.58.2-noble

WORKDIR /app

# CI=true → HTML reporter never tries to open a browser inside the container
ENV CI=true

# Install dependencies first (cached layer — only rebuilt when the lockfile changes)
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Copy Playwright config and tests
COPY playwright.config.ts ./
COPY tests/ ./tests/

# Default: run every test, print progress to the console, write the HTML report.
# Any extra args are appended, e.g. `docker compose run --rm tests tests/api`
ENTRYPOINT ["npx", "playwright", "test", "--reporter=html,line"]
