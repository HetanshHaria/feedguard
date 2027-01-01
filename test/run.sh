#!/bin/bash
# Bundles the server, starts the local test server and runs the API checks.
cd "$(dirname "$0")/.."; npm run -s bundle || exit 1
node test/server.mjs > /tmp/srv.log 2>&1 & P=$!; trap "kill $P" EXIT; sleep 2
for t in "${@:-test/e2e.mjs}"; do node $t || exit 1; done
